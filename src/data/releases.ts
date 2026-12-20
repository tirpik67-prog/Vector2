export interface ReleaseNote {
  version: string;
  channel: string;
  headline: string;
  summary: string;
  highlights: { title: string; description: string }[];
}

export const CURRENT_VERSION = "0.1.1";

export const RELEASES: ReleaseNote[] = [
  {
    version: CURRENT_VERSION,
    channel: "Engine preview",
    headline: "A better place to debug.",
    summary:
      "The Vector Core preview adds PS2-style scratchpad memory, atomic load/store support, and a small debugger for stepping through compatible ELF homebrew.",
    highlights: [
      {
        title: "Scratchpad memory",
        description:
          "ELF segments and byte, halfword, and word accesses can now use the 16 KiB scratchpad at 0x70000000 as well as 32 MiB main RAM.",
      },
      {
        title: "Atomic and cache-control instructions",
        description:
          "Added LL/SC reservations, SYNC, and harmless CACHE/PREF handling for single-threaded homebrew that uses these instructions.",
      },
      {
        title: "Step, break, inspect",
        description:
          "Pause at the current PC, toggle a breakpoint, execute one instruction, decode the next instruction, and inspect all 32 general registers.",
      },
      {
        title: "Safer continue and reset",
        description:
          "Breakpoints and user pauses resume at the current PC; clean BREAKs can restart, while faults require an explicit reset or reload.",
      },
      {
        title: "Real game launch remains PCSX2-backed",
        description:
          "The lightweight core is still not a commercial-game emulator. Add your own disc image and launch it through your configured PCSX2 install.",
      },
    ],
  },
];
