import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import ts from "typescript";

const source = await readFile(new URL("../src/engine/core.ts", import.meta.url), "utf8");
const compiled = ts.transpileModule(source, {
  compilerOptions: { target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.ESNext },
  reportDiagnostics: true,
});
const errors = (compiled.diagnostics ?? []).filter((diagnostic) => diagnostic.category === ts.DiagnosticCategory.Error);
assert.equal(errors.length, 0, errors.map((diagnostic) => ts.flattenDiagnosticMessageText(diagnostic.messageText, "\n")).join("\n"));
const engine = await import(`data:text/javascript;base64,${Buffer.from(compiled.outputText).toString("base64")}`);

function makeElf(words, { entry = 0x00100000 } = {}) {
  const segmentOffset = 84;
  const bytes = new Uint8Array(segmentOffset + words.length * 4);
  const view = new DataView(bytes.buffer);
  bytes.set([0x7f, 0x45, 0x4c, 0x46, 1, 1, 1], 0);
  view.setUint16(16, 2, true); // ET_EXEC
  view.setUint16(18, 8, true); // EM_MIPS
  view.setUint32(20, 1, true);
  view.setUint32(24, entry, true);
  view.setUint32(28, 52, true);
  view.setUint16(40, 52, true);
  view.setUint16(42, 32, true);
  view.setUint16(44, 1, true);
  view.setUint32(52, 1, true); // PT_LOAD
  view.setUint32(56, segmentOffset, true);
  view.setUint32(60, entry, true);
  view.setUint32(64, entry, true);
  view.setUint32(68, words.length * 4, true);
  view.setUint32(72, words.length * 4 + 16, true); // exercise BSS zero-fill
  view.setUint32(76, 5, true);
  view.setUint32(80, 4, true);
  words.forEach((word, index) => view.setUint32(segmentOffset + index * 4, word >>> 0, true));
  return bytes;
}

test("diagnostic executes MIPS instructions and paints the 256x128 RAM buffer", () => {
  const core = new engine.MipsCore();
  core.loadDiagnostic();
  let slices = 0;
  while (!core.halted && slices < 200) {
    core.runSlice(8192);
    slices += 1;
  }
  assert.equal(core.halted, true);
  assert.equal(core.haltReason, "BREAK instruction");
  assert.ok(core.cycles > 480_000 && core.cycles < 510_000, `unexpected cycle count ${core.cycles}`);

  const pixels = core.framebuffer();
  assert.equal(pixels.length, 256 * 128 * 4);
  assert.deepEqual(Array.from(pixels.slice(0, 4)), [0, 0, 255, 255]);
  assert.deepEqual(Array.from(pixels.slice(4, 8)), [1, 0, 254, 255]);
  const rowOne = 128 * 4;
  assert.deepEqual(Array.from(pixels.slice(rowOne, rowOne + 4)), [128, 1, 127, 255]);
  assert.deepEqual(Array.from(pixels.slice(-4)), [255, 255, 0, 255]);
});

test("ELF32 MIPS loader enters a program, applies BSS, and honors branch delay slots", () => {
  const core = new engine.MipsCore();
  const program = makeElf([
    0x20080000, // addiu t0, zero, 0
    0x10000002, // beq zero, zero, +2 -> instruction 4 after the delay slot
    0x20080007, // delay slot: addiu t0, zero, 7
    0x20080009, // skipped by branch
    0x0000000d, // break
  ]);
  const image = core.loadElf(program, "delay-slot-test.elf");
  assert.equal(image.entry, 0x00100000);
  assert.equal(core.registers[29], 0x01fff000);
  assert.equal(core.ram[0x00100000 + 5 * 4], 0); // zero-filled BSS starts after the file words
  core.runSlice(20);
  assert.equal(core.halted, true);
  assert.equal(core.registers[8], 7);
  assert.equal(core.haltReason, "BREAK instruction");
});

test("unsupported memory is reported as a deterministic core fault", () => {
  const core = new engine.MipsCore();
  const program = makeElf([
    0x3c011000, // lui at, 0x1000 -> unmapped 0x10000000
    0x8c220000, // lw v0, 0(at)
    0x0000000d,
  ]);
  core.loadElf(program, "fault-test.elf");
  core.runSlice(10);
  assert.equal(core.halted, true);
  assert.match(core.haltReason, /outside the 32 MiB RAM and 16 KiB scratchpad map/);
  assert.match(core.haltReason, /0x00100004/);
});

test("scratchpad address 0x70000000 supports ELF loads and word access", () => {
  const codeInScratchpad = new engine.MipsCore();
  codeInScratchpad.loadElf(makeElf([0x0000000d], { entry: 0x70000000 }), "scratchpad-code.elf");
  assert.equal(codeInScratchpad.scratchpad[0], 0x0d);
  codeInScratchpad.runSlice(2);
  assert.equal(codeInScratchpad.haltReason, "BREAK instruction");

  const core = new engine.MipsCore();
  core.loadElf(makeElf([
    0x3c087000, // lui t0, 0x7000
    0x24091234, // addiu t1, zero, 0x1234
    0xad090000, // sw t1, 0(t0)
    0x8d0a0000, // lw t2, 0(t0)
    0x0000000d,
  ]), "scratchpad-test.elf");
  core.runSlice(20);
  assert.equal(core.halted, true);
  assert.equal(core.registers[10], 0x1234);
  assert.deepEqual(Array.from(core.scratchpad.slice(0, 4)), [0x34, 0x12, 0, 0]);
});

test("LL/SC succeeds without interference and fails after another memory write", () => {
  const success = new engine.MipsCore();
  success.loadElf(makeElf([
    0x3c080001, // lui t0, 1 -> 0x10000
    0xc1090000, // ll t1, 0(t0)
    0x25290001, // addiu t1, t1, 1
    0xe1090000, // sc t1, 0(t0)
    0x8d0a0000, // lw t2, 0(t0)
    0x0000000d,
  ]), "ll-sc-success.elf");
  success.runSlice(20);
  assert.equal(success.registers[9], 1, "SC returns success in its target register");
  assert.equal(success.registers[10], 1);
  assert.equal(success.ram[0x10000], 1);

  const failed = new engine.MipsCore();
  failed.loadElf(makeElf([
    0x3c080001, // lui t0, 1 -> 0x10000
    0xc1090000, // ll t1, 0(t0)
    0x240a0055, // addiu t2, zero, 0x55
    0xad0a0004, // sw t2, 4(t0), invalidating the reservation
    0xe1090000, // sc t1, 0(t0), must fail
    0x0000000d,
  ]), "ll-sc-failure.elf");
  failed.runSlice(20);
  assert.equal(failed.registers[9], 0);
  assert.equal(failed.ram[0x10000], 0);
  assert.equal(failed.ram[0x10004], 0x55);
});

test("single-step debugger pauses on breakpoints and continues from the current PC", () => {
  const core = new engine.MipsCore();
  const entry = 0x00100000;
  core.loadElf(makeElf([
    0x24020001, // addiu v0, zero, 1
    0x24420001, // addiu v0, v0, 1
    0x0000000d, // break
  ]), "debugger-test.elf");
  core.addBreakpoint(entry + 4);
  core.runSlice(20);
  assert.equal(core.halted, true);
  assert.equal(core.cycles, 1);
  assert.equal(core.pc, entry + 4);
  assert.match(core.haltReason, /Breakpoint at 0x00100004/);
  assert.equal(core.resume(), true);
  const step = core.stepInstruction();
  assert.equal(step.halted, false);
  assert.equal(core.cycles, 2);
  assert.equal(core.registers[2], 2);
  assert.match(engine.disassembleMips(core.instructionAt()), /break/);
  core.stepInstruction();
  assert.equal(core.haltReason, "BREAK instruction");
});

test("invalid and non-MIPS ELF files are rejected before loading", () => {
  assert.throws(() => engine.parseElf32(new Uint8Array(20)), /header is truncated/);
  const data = makeElf([0x0000000d]);
  new DataView(data.buffer).setUint16(18, 3, true);
  assert.throws(() => engine.parseElf32(data), /not MIPS/);
});
