export const RAM_BYTES = 32 * 1024 * 1024;
export const SCRATCHPAD_BYTES = 16 * 1024;
export const SCRATCHPAD_BASE = 0x70000000;
export const FRAMEBUFFER = { address: 0x10000, width: 256, height: 128 } as const;

export interface ElfSegment {
  address: number;
  fileOffset: number;
  fileSize: number;
  memorySize: number;
}

export interface LoadedElf {
  entry: number;
  gp: number;
  segments: ElfSegment[];
}

export interface CoreSlice {
  cycles: number;
  pc: number;
  halted: boolean;
  reason: string;
}

const u32 = (value: number) => value >>> 0;
const signed16 = (value: number) => (value << 16) >> 16;
const hex = (value: number) => `0x${u32(value).toString(16).padStart(8, "0")}`;

type MemoryRegion = "ram" | "scratchpad";
interface MemoryLocation { region: MemoryRegion; offset: number; }

function memoryLocation(address: number, size: number): MemoryLocation {
  const virtual = u32(address);
  if (!Number.isSafeInteger(size) || size < 0) throw new Error("Invalid memory access size");
  if (virtual >= SCRATCHPAD_BASE && size <= SCRATCHPAD_BASE + SCRATCHPAD_BYTES - virtual) {
    return { region: "scratchpad", offset: virtual - SCRATCHPAD_BASE };
  }
  const physical = virtual & 0x1fffffff;
  if (physical + size > RAM_BYTES) {
    throw new Error(`Address ${hex(address)} is outside the 32 MiB RAM and 16 KiB scratchpad map`);
  }
  return { region: "ram", offset: physical };
}

/** Parse the statically linked, little-endian ELF32/MIPS executables used by PS2 homebrew. */
export function parseElf32(input: Uint8Array): LoadedElf {
  if (input.byteLength < 52) throw new Error("ELF header is truncated");
  const view = new DataView(input.buffer, input.byteOffset, input.byteLength);
  const u16 = (offset: number) => view.getUint16(offset, true);
  const read32 = (offset: number) => view.getUint32(offset, true);

  if (input[0] !== 0x7f || input[1] !== 0x45 || input[2] !== 0x4c || input[3] !== 0x46) {
    throw new Error("This file does not have an ELF signature");
  }
  if (input[4] !== 1) throw new Error("Only 32-bit ELF files are supported");
  if (input[5] !== 1) throw new Error("Only little-endian ELF files are supported");
  if (u16(18) !== 8) throw new Error("ELF machine type is not MIPS");
  if (read32(20) !== 1) throw new Error("Unsupported ELF version");
  if (u16(16) !== 2 && u16(16) !== 3) {
    throw new Error("Expected an executable or static-position ELF file");
  }

  const entry = read32(24);
  const programOffset = read32(28);
  const programEntrySize = u16(42);
  const programCount = u16(44);
  if (!programCount || programEntrySize < 32) throw new Error("ELF has no usable program headers");
  if (programOffset + programEntrySize * programCount > input.byteLength) {
    throw new Error("ELF program headers are truncated");
  }

  const segments: ElfSegment[] = [];
  let gp = 0;
  for (let index = 0; index < programCount; index += 1) {
    const header = programOffset + index * programEntrySize;
    const type = read32(header);
    const fileOffset = read32(header + 4);
    const address = read32(header + 8);
    const fileSize = read32(header + 16);
    const memorySize = read32(header + 20);

    // PT_MIPS_REGINFO stores the initial global pointer in the last word.
    if (type === 0x70000000 && fileSize >= 24 && fileOffset + 24 <= input.byteLength) {
      gp = read32(fileOffset + 20);
    }
    if (type !== 1 || memorySize === 0) continue; // PT_LOAD
    if (fileSize > memorySize) throw new Error("ELF segment file size exceeds its memory size");
    if (fileOffset + fileSize > input.byteLength) throw new Error("ELF segment data is truncated");
    memoryLocation(address, memorySize);
    segments.push({ address, fileOffset, fileSize, memorySize });
  }
  if (segments.length === 0) throw new Error("ELF has no loadable segments");
  if ((entry & 3) !== 0) throw new Error(`ELF entry point ${hex(entry)} is not word-aligned`);
  memoryLocation(entry, 4);

  // A few homebrew linkers put .reginfo in the section table rather than a PT_MIPS_REGINFO header.
  const sectionOffset = read32(32);
  const sectionEntrySize = u16(46);
  const sectionCount = u16(48);
  if (!gp && sectionOffset && sectionEntrySize >= 40 && sectionCount <= 4096) {
    if (sectionOffset + sectionEntrySize * sectionCount <= input.byteLength) {
      for (let index = 0; index < sectionCount; index += 1) {
        const section = sectionOffset + index * sectionEntrySize;
        if (read32(section + 4) !== 0x70000006) continue; // SHT_MIPS_REGINFO
        const offset = read32(section + 16);
        const size = read32(section + 20);
        if (size >= 24 && offset + 24 <= input.byteLength) gp = read32(offset + 20);
        break;
      }
    }
  }

  return { entry, gp, segments };
}

function encodeI(op: number, rs: number, rt: number, immediate: number): number {
  return u32((op << 26) | (rs << 21) | (rt << 16) | (immediate & 0xffff));
}

function encodeR(rs: number, rt: number, rd: number, shift: number, fn: number): number {
  return u32((rs << 21) | (rt << 16) | (rd << 11) | (shift << 6) | fn);
}

export const GPR_NAMES = [
  "$zero", "$at", "$v0", "$v1", "$a0", "$a1", "$a2", "$a3",
  "$t0", "$t1", "$t2", "$t3", "$t4", "$t5", "$t6", "$t7",
  "$s0", "$s1", "$s2", "$s3", "$s4", "$s5", "$s6", "$s7",
  "$t8", "$t9", "$k0", "$k1", "$gp", "$sp", "$fp", "$ra",
] as const;

/** A compact debugger disassembler for the instructions implemented by this core. */
export function disassembleMips(instruction: number): string {
  const word = u32(instruction);
  const opcode = word >>> 26;
  const rs = (word >>> 21) & 31;
  const rt = (word >>> 16) & 31;
  const rd = (word >>> 11) & 31;
  const shift = (word >>> 6) & 31;
  const fn = word & 63;
  const immediate = word & 0xffff;
  const signed = signed16(immediate);
  const r = (index: number) => GPR_NAMES[index];
  const imm = (value: number) => `${value < 0 ? "-" : ""}0x${Math.abs(value).toString(16)}`;
  const iType = (name: string) => `${name} ${r(rt)}, ${r(rs)}, ${imm(signed)}`;

  if (opcode === 0) {
    const names: Record<number, string> = {
      0x00: "sll", 0x02: "srl", 0x03: "sra", 0x04: "sllv", 0x06: "srlv", 0x07: "srav",
      0x0a: "movz", 0x0b: "movn", 0x20: "add", 0x21: "addu", 0x22: "sub", 0x23: "subu",
      0x24: "and", 0x25: "or", 0x26: "xor", 0x27: "nor", 0x2a: "slt", 0x2b: "sltu",
    };
    if (fn === 0x08) return `jr ${r(rs)}`;
    if (fn === 0x09) return `jalr ${r(rd)}, ${r(rs)}`;
    if (fn === 0x0c) return "syscall";
    if (fn === 0x0d) return "break";
    if (fn === 0x0f) return "sync";
    if (fn === 0x10) return `mfhi ${r(rd)}`;
    if (fn === 0x11) return `mthi ${r(rs)}`;
    if (fn === 0x12) return `mflo ${r(rd)}`;
    if (fn === 0x13) return `mtlo ${r(rs)}`;
    if (fn === 0x18 || fn === 0x19 || fn === 0x1a || fn === 0x1b) {
      const name = ({ 0x18: "mult", 0x19: "multu", 0x1a: "div", 0x1b: "divu" } as Record<number, string>)[fn];
      return `${name} ${r(rs)}, ${r(rt)}`;
    }
    if (names[fn]) {
      if (fn <= 0x07) return `${names[fn]} ${r(rd)}, ${r(rt)}, ${fn <= 3 ? shift : r(rs)}`;
      if (fn === 0x0a || fn === 0x0b) return `${names[fn]} ${r(rd)}, ${r(rs)}, ${r(rt)}`;
      return `${names[fn]} ${r(rd)}, ${r(rs)}, ${r(rt)}`;
    }
    return `.word ${hex(word)}`;
  }

  if (opcode === 2 || opcode === 3) return `${opcode === 2 ? "j" : "jal"} ${hex((word & 0x03ffffff) << 2)}`;
  if (opcode === 4 || opcode === 5) return `${opcode === 4 ? "beq" : "bne"} ${r(rs)}, ${r(rt)}, ${imm(signed)}`;
  if (opcode === 6 || opcode === 7) return `${opcode === 6 ? "blez" : "bgtz"} ${r(rs)}, ${imm(signed)}`;
  if (opcode === 1) return `${({ 0: "bltz", 1: "bgez", 16: "bltzal", 17: "bgezal" } as Record<number, string>)[rt] ?? ".word"} ${r(rs)}, ${imm(signed)}`;
  if (opcode === 8 || opcode === 9 || opcode === 10 || opcode === 11) return iType(({ 8: "addi", 9: "addiu", 10: "slti", 11: "sltiu" } as Record<number, string>)[opcode]);
  if (opcode === 12 || opcode === 13 || opcode === 14) return `${({ 12: "andi", 13: "ori", 14: "xori" } as Record<number, string>)[opcode]} ${r(rt)}, ${r(rs)}, 0x${immediate.toString(16)}`;
  if (opcode === 15) return `lui ${r(rt)}, 0x${immediate.toString(16)}`;
  if (opcode === 16) {
    if (rs === 0) return `mfc0 ${r(rt)}, $${rd}`;
    if (rs === 4) return `mtc0 ${r(rt)}, $${rd}`;
    if (rs === 16 && fn === 0x18) return "eret";
    return `.word ${hex(word)}`;
  }
  const memoryNames: Record<number, string> = {
    0x20: "lb", 0x21: "lh", 0x22: "lwl", 0x23: "lw", 0x24: "lbu", 0x25: "lhu", 0x26: "lwr",
    0x28: "sb", 0x29: "sh", 0x2a: "swl", 0x2b: "sw", 0x2e: "swr", 0x30: "ll", 0x38: "sc",
  };
  if (memoryNames[opcode]) return `${memoryNames[opcode]} ${r(rt)}, ${imm(signed)}(${r(rs)})`;
  if (opcode === 0x2f) return `cache ${rt}, ${imm(signed)}(${r(rs)})`;
  if (opcode === 0x33) return `pref ${rt}, ${imm(signed)}(${r(rs)})`;
  return `.word ${hex(word)}`;
}

/**
 * A small, deterministic MIPS-I-style interpreter for ELF homebrew and diagnostics.
 * It is deliberately not a full Emotion Engine, GS, IOP, VU, or BIOS implementation.
 */
export class MipsCore {
  readonly ram = new Uint8Array(RAM_BYTES);
  readonly scratchpad = new Uint8Array(SCRATCHPAD_BYTES);
  readonly registers = new Uint32Array(32);
  readonly cop0 = new Uint32Array(32);
  readonly breakpoints = new Set<number>();
  private reservation: MemoryLocation | null = null;
  private skipBreakpointAddress: number | null = null;
  hi = 0;
  lo = 0;
  pc = 0;
  nextPc = 4;
  cycles = 0;
  halted = true;
  haltReason = "Load an ELF or run the diagnostic to start the core.";
  sourceName = "";
  entryPoint = 0;

  loadElf(input: Uint8Array, name = "ELF homebrew"): LoadedElf {
    const image = parseElf32(input);
    this.ram.fill(0);
    this.scratchpad.fill(0);
    this.breakpoints.clear();
    this.reservation = null;
    for (const segment of image.segments) {
      const destination = memoryLocation(segment.address, segment.memorySize);
      const target = destination.region === "ram" ? this.ram : this.scratchpad;
      target.set(input.subarray(segment.fileOffset, segment.fileOffset + segment.fileSize), destination.offset);
      // Both memory regions were cleared above, so the remainder of each segment is zero-filled BSS.
    }
    this.sourceName = name;
    this.entryPoint = image.entry;
    this.resetCpu(image.entry, image.gp);
    return image;
  }

  loadDiagnostic(): void {
    this.ram.fill(0);
    this.scratchpad.fill(0);
    this.breakpoints.clear();
    this.reservation = null;
    const codeAddress = 0x00100000;
    const loopIndex = 4;
    const words = [
      encodeI(0x09, 0, 8, 0), // addiu t0, zero, 0  (pixel index)
      encodeI(0x0f, 0, 9, 1), // lui   t1, 1        (framebuffer at 0x10000)
      encodeI(0x0f, 0, 10, 1), // lui   t2, 1        (32768 pixels after shift)
      encodeR(0, 10, 10, 1, 0x02), // srl t2, t2, 1
      encodeI(0x0c, 8, 11, 0xff), // loop: andi t3, t0, 255 (red)
      encodeR(0, 8, 12, 7, 0x02), // srl t4, t0, 7 (row / green)
      encodeI(0x0c, 12, 12, 0xff), // andi t4, t4, 255
      encodeR(0, 12, 12, 8, 0x00), // sll t4, t4, 8
      encodeR(11, 12, 11, 0, 0x25), // or t3, t3, t4
      encodeI(0x0c, 8, 13, 0xff), // andi t5, t0, 255
      encodeI(0x0e, 13, 13, 0xff), // xori t5, t5, 255 (blue)
      encodeR(0, 13, 13, 16, 0x00), // sll t5, t5, 16
      encodeR(11, 13, 11, 0, 0x25), // or t3, t3, t5
      encodeI(0x2b, 9, 11, 0), // sw t3, 0(t1)
      encodeI(0x09, 8, 8, 1), // addiu t0, t0, 1
      encodeI(0x09, 9, 9, 4), // addiu t1, t1, 4
      encodeI(0x09, 10, 10, -1), // addiu t2, t2, -1
      encodeI(0x05, 10, 0, loopIndex - 18), // bne t2, zero, loop
      0, // branch delay slot
      0x0000000d, // break
    ];
    for (let index = 0; index < words.length; index += 1) {
      this.writeU32(codeAddress + index * 4, words[index]);
    }
    this.sourceName = "Built-in color-bar diagnostic";
    this.entryPoint = codeAddress;
    this.resetCpu(codeAddress, 0);
  }

  resetCpu(entry = this.entryPoint, gp = 0): void {
    this.registers.fill(0);
    this.cop0.fill(0);
    this.hi = 0;
    this.lo = 0;
    this.pc = u32(entry);
    this.nextPc = u32(entry + 4);
    this.cycles = 0;
    this.halted = false;
    this.haltReason = "Running";
    this.reservation = null;
    this.skipBreakpointAddress = null;
    this.registers[28] = u32(gp);
    this.registers[29] = 0x01fff000; // a useful top-of-RAM stack for simple homebrew
  }

  stop(reason = "Stopped by user"): void {
    this.halted = true;
    this.haltReason = reason;
  }

  addBreakpoint(address: number): void {
    const normalized = u32(address);
    if (normalized & 3) throw new Error("Breakpoint address must be word-aligned");
    memoryLocation(normalized, 4);
    this.breakpoints.add(normalized);
  }

  removeBreakpoint(address: number): void {
    this.breakpoints.delete(u32(address));
  }

  resume(): boolean {
    if (!this.halted) return true;
    if (this.haltReason !== "Stopped by user" && !this.haltReason.startsWith("Breakpoint at ")) return false;
    this.halted = false;
    this.haltReason = "Running";
    this.skipBreakpointAddress = this.pc;
    return true;
  }

  stepInstruction(): CoreSlice {
    if (this.halted && !this.resume()) {
      return { cycles: this.cycles, pc: this.pc, halted: true, reason: this.haltReason };
    }
    // A requested step always executes the current instruction, even on a breakpoint.
    this.skipBreakpointAddress = null;
    this.step();
    return { cycles: this.cycles, pc: this.pc, halted: this.halted, reason: this.haltReason };
  }

  instructionAt(address = this.pc): number {
    return this.readU32(address);
  }

  runSlice(budget = 8192): CoreSlice {
    let executed = 0;
    const limit = Math.max(0, Math.floor(budget));
    while (executed < limit && !this.halted) {
      if (this.breakpoints.has(this.pc)) {
        if (this.skipBreakpointAddress === this.pc) this.skipBreakpointAddress = null;
        else {
          this.halted = true;
          this.haltReason = `Breakpoint at ${hex(this.pc)}`;
          break;
        }
      } else if (this.skipBreakpointAddress !== null) {
        this.skipBreakpointAddress = null;
      }
      this.step();
      executed += 1;
    }
    return { cycles: this.cycles, pc: this.pc, halted: this.halted, reason: this.haltReason };
  }

  framebuffer(): Uint8ClampedArray {
    const pixels = new Uint8ClampedArray(FRAMEBUFFER.width * FRAMEBUFFER.height * 4);
    const location = memoryLocation(FRAMEBUFFER.address, FRAMEBUFFER.width * FRAMEBUFFER.height * 4);
    const memory = location.region === "ram" ? this.ram : this.scratchpad;
    const start = location.offset;
    for (let index = 0; index < FRAMEBUFFER.width * FRAMEBUFFER.height; index += 1) {
      const source = start + index * 4;
      const target = index * 4;
      pixels[target] = memory[source];
      pixels[target + 1] = memory[source + 1];
      pixels[target + 2] = memory[source + 2];
      pixels[target + 3] = 0xff;
    }
    return pixels;
  }

  private memoryFor(location: MemoryLocation): Uint8Array {
    return location.region === "ram" ? this.ram : this.scratchpad;
  }

  private sameWord(left: MemoryLocation, right: MemoryLocation): boolean {
    return left.region === right.region && (left.offset & ~3) === (right.offset & ~3);
  }

  private readU8(address: number): number {
    const location = memoryLocation(address, 1);
    return this.memoryFor(location)[location.offset];
  }

  private readU16(address: number): number {
    if (address & 1) throw new Error(`Unaligned halfword read at ${hex(address)}`);
    const location = memoryLocation(address, 2);
    const memory = this.memoryFor(location);
    return memory[location.offset] | (memory[location.offset + 1] << 8);
  }

  private readU32(address: number): number {
    if (address & 3) throw new Error(`Unaligned word read at ${hex(address)}`);
    const location = memoryLocation(address, 4);
    const memory = this.memoryFor(location);
    const at = location.offset;
    return u32(memory[at] | (memory[at + 1] << 8) | (memory[at + 2] << 16) | (memory[at + 3] << 24));
  }

  private writeU8(address: number, value: number): void {
    const location = memoryLocation(address, 1);
    this.reservation = null;
    this.memoryFor(location)[location.offset] = value & 0xff;
  }

  private writeU16(address: number, value: number): void {
    if (address & 1) throw new Error(`Unaligned halfword write at ${hex(address)}`);
    const location = memoryLocation(address, 2);
    const memory = this.memoryFor(location);
    this.reservation = null;
    memory[location.offset] = value & 0xff;
    memory[location.offset + 1] = (value >>> 8) & 0xff;
  }

  private writeU32(address: number, value: number): void {
    if (address & 3) throw new Error(`Unaligned word write at ${hex(address)}`);
    const location = memoryLocation(address, 4);
    const memory = this.memoryFor(location);
    this.reservation = null;
    const at = location.offset;
    memory[at] = value & 0xff;
    memory[at + 1] = (value >>> 8) & 0xff;
    memory[at + 2] = (value >>> 16) & 0xff;
    memory[at + 3] = (value >>> 24) & 0xff;
  }

  private step(): void {
    const instructionAddress = this.pc;
    try {
      const instruction = this.readU32(this.pc);
      const oldNextPc = this.nextPc;
      const sequentialPc = u32(oldNextPc + 4);
      this.nextPc = sequentialPc;

      const opcode = instruction >>> 26;
      const rs = (instruction >>> 21) & 31;
      const rt = (instruction >>> 16) & 31;
      const rd = (instruction >>> 11) & 31;
      const shift = (instruction >>> 6) & 31;
      const functionCode = instruction & 63;
      const immediate = instruction & 0xffff;
      const offset = signed16(immediate);
      const left = this.registers[rs];
      const right = this.registers[rt];
      let skipDelaySlot = false;
      const branch = (take: boolean) => {
        if (take) this.nextPc = u32(oldNextPc + (offset << 2));
      };

      switch (opcode) {
        case 0x00: {
          switch (functionCode) {
            case 0x00: this.registers[rd] = u32(right << shift); break; // SLL
            case 0x02: this.registers[rd] = right >>> shift; break; // SRL
            case 0x03: this.registers[rd] = u32((right | 0) >> shift); break; // SRA
            case 0x04: this.registers[rd] = u32(right << (left & 31)); break; // SLLV
            case 0x06: this.registers[rd] = right >>> (left & 31); break; // SRLV
            case 0x07: this.registers[rd] = u32((right | 0) >> (left & 31)); break; // SRAV
            case 0x08: this.nextPc = left; break; // JR
            case 0x09: {
              const target = left;
              this.registers[rd] = u32(oldNextPc + 4);
              this.nextPc = target;
              break;
            }
            case 0x0a: if (right === 0) this.registers[rd] = left; break; // MOVZ
            case 0x0b: if (right !== 0) this.registers[rd] = left; break; // MOVN
            case 0x0c: throw new Error("SYSCALL exception is not implemented in the lightweight core");
            case 0x0d:
              this.halted = true;
              this.haltReason = "BREAK instruction";
              break;
            case 0x0f: break; // SYNC: execution is single-threaded in this interpreter
            case 0x10: this.registers[rd] = this.hi; break; // MFHI
            case 0x11: this.hi = left; break; // MTHI
            case 0x12: this.registers[rd] = this.lo; break; // MFLO
            case 0x13: this.lo = left; break; // MTLO
            case 0x18: {
              const product = BigInt.asIntN(64, BigInt(left | 0) * BigInt(right | 0));
              this.lo = Number(BigInt.asUintN(32, product));
              this.hi = Number(BigInt.asUintN(32, product >> 32n));
              break;
            }
            case 0x19: {
              const product = BigInt(left) * BigInt(right);
              this.lo = Number(BigInt.asUintN(32, product));
              this.hi = Number(BigInt.asUintN(32, product >> 32n));
              break;
            }
            case 0x1a: {
              const dividend = left | 0;
              const divisor = right | 0;
              if (divisor !== 0) {
                this.lo = u32(Math.trunc(dividend / divisor));
                this.hi = u32(dividend % divisor);
              }
              break;
            }
            case 0x1b:
              if (right !== 0) {
                this.lo = Math.floor(left / right) >>> 0;
                this.hi = left % right;
              }
              break;
            case 0x20: case 0x21: this.registers[rd] = u32((left | 0) + (right | 0)); break; // ADD/U
            case 0x22: case 0x23: this.registers[rd] = u32((left | 0) - (right | 0)); break; // SUB/U
            case 0x24: this.registers[rd] = left & right; break;
            case 0x25: this.registers[rd] = left | right; break;
            case 0x26: this.registers[rd] = left ^ right; break;
            case 0x27: this.registers[rd] = ~(left | right); break;
            case 0x2a: this.registers[rd] = (left | 0) < (right | 0) ? 1 : 0; break;
            case 0x2b: this.registers[rd] = left < right ? 1 : 0; break;
            default: throw new Error(`Unsupported SPECIAL function 0x${functionCode.toString(16)}`);
          }
          break;
        }
        case 0x01: { // REGIMM branches
          const take = rt === 0 || rt === 16 ? (left | 0) < 0 : rt === 1 || rt === 17 ? (left | 0) >= 0 : false;
          if (![0, 1, 16, 17].includes(rt)) throw new Error(`Unsupported REGIMM variant ${rt}`);
          if (take && (rt === 16 || rt === 17)) this.registers[31] = u32(oldNextPc + 4);
          branch(take);
          break;
        }
        case 0x02: this.nextPc = u32((oldNextPc & 0xf0000000) | ((instruction & 0x03ffffff) << 2)); break; // J
        case 0x03:
          this.registers[31] = u32(oldNextPc + 4);
          this.nextPc = u32((oldNextPc & 0xf0000000) | ((instruction & 0x03ffffff) << 2));
          break; // JAL
        case 0x04: branch(left === right); break;
        case 0x05: branch(left !== right); break;
        case 0x06: branch((left | 0) <= 0); break;
        case 0x07: branch((left | 0) > 0); break;
        case 0x08: this.registers[rt] = u32((left | 0) + offset); break; // ADDI
        case 0x09: this.registers[rt] = u32(left + offset); break; // ADDIU
        case 0x0a: this.registers[rt] = (left | 0) < offset ? 1 : 0; break; // SLTI
        case 0x0b: this.registers[rt] = left < u32(offset) ? 1 : 0; break; // SLTIU
        case 0x0c: this.registers[rt] = left & immediate; break; // ANDI
        case 0x0d: this.registers[rt] = left | immediate; break; // ORI
        case 0x0e: this.registers[rt] = left ^ immediate; break; // XORI
        case 0x0f: this.registers[rt] = u32(immediate << 16); break; // LUI
        case 0x10: { // COP0: minimal register transfers and ERET
          if (rs === 0) this.registers[rt] = this.cop0[rd]; // MFC0
          else if (rs === 4) this.cop0[rd] = right; // MTC0
          else if (rs === 16 && functionCode === 0x18) {
            this.pc = this.cop0[14];
            this.nextPc = u32(this.pc + 4);
            skipDelaySlot = true;
          } else {
            throw new Error("Unsupported COP0 instruction");
          }
          break;
        }
        case 0x20: this.registers[rt] = u32((this.readU8(u32(left + offset)) << 24) >> 24); break; // LB
        case 0x21: this.registers[rt] = u32((this.readU16(u32(left + offset)) << 16) >> 16); break; // LH
        case 0x22: { // LWL, little-endian merge
          const address = u32(left + offset);
          const word = this.readU32(address & ~3);
          const byte = address & 3;
          const keep = 0x00ffffff >>> (byte * 8);
          this.registers[rt] = u32((right & keep) | (word << ((3 - byte) * 8)));
          break;
        }
        case 0x23: this.registers[rt] = this.readU32(u32(left + offset)); break; // LW
        case 0x24: this.registers[rt] = this.readU8(u32(left + offset)); break; // LBU
        case 0x25: this.registers[rt] = this.readU16(u32(left + offset)); break; // LHU
        case 0x26: { // LWR, little-endian merge
          const address = u32(left + offset);
          const word = this.readU32(address & ~3);
          const byte = address & 3;
          const keep = ~(0xffffffff >>> (byte * 8));
          this.registers[rt] = u32((right & keep) | (word >>> (byte * 8)));
          break;
        }
        case 0x28: this.writeU8(u32(left + offset), right); break; // SB
        case 0x29: this.writeU16(u32(left + offset), right); break; // SH
        case 0x2a: { // SWL
          const address = u32(left + offset);
          const aligned = address & ~3;
          const byte = address & 3;
          const oldWord = this.readU32(aligned);
          const keep = 0xffffff00 << (byte * 8);
          this.writeU32(aligned, u32((oldWord & keep) | (right >>> ((3 - byte) * 8))));
          break;
        }
        case 0x2b: this.writeU32(u32(left + offset), right); break; // SW
        case 0x2e: { // SWR
          const address = u32(left + offset);
          const aligned = address & ~3;
          const byte = address & 3;
          const oldWord = this.readU32(aligned);
          const keep = byte === 0 ? 0 : (2 ** (byte * 8) - 1);
          this.writeU32(aligned, u32((oldWord & keep) | (right << (byte * 8))));
          break;
        }
        case 0x2f: break; // CACHE is advisory in a flat-memory interpreter
        case 0x30: { // LL
          const address = u32(left + offset);
          this.registers[rt] = this.readU32(address);
          this.reservation = memoryLocation(address, 4);
          break;
        }
        case 0x33: break; // PREF is advisory; memory is already directly accessible
        case 0x38: { // SC
          const address = u32(left + offset);
          if (address & 3) throw new Error(`Unaligned word write at ${hex(address)}`);
          const location = memoryLocation(address, 4);
          const success = this.reservation !== null && this.sameWord(this.reservation, location);
          this.reservation = null;
          if (success) this.writeU32(address, right);
          this.registers[rt] = success ? 1 : 0;
          break;
        }
        default: throw new Error(`Unsupported opcode 0x${opcode.toString(16)}`);
      }

      if (!skipDelaySlot) this.pc = oldNextPc;
      this.registers[0] = 0;
      this.cycles += 1;
    } catch (error) {
      this.halted = true;
      this.haltReason = `${error instanceof Error ? error.message : String(error)} at ${hex(instructionAddress)}`;
      this.cycles += 1;
    }
  }
}
