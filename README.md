# Vector2

Vector2 is a local-first PlayStation 2 library and launcher, with an experimental MIPS ELF lab. The desktop app hands disc images to a PCSX2 installation you choose; the in-app core is a small, testable homebrew runtime — it is not a replacement for PCSX2.

## Run the app

Use Node.js 22.12+ and npm:

```sh
npm ci
npm run dev
```

For the Electron desktop app, build the single-file UI and start Electron:

```sh
npm run build
npx electron desktop.cjs
```

In Vector2, choose your trusted PCSX2 executable in Settings, then use **Add games** to import paths to your own ISO, BIN, CHD, CSO, ELF, and other supported files. Disc images launch in PCSX2's own window. BIOS setup, graphics, audio, and controller configuration remain in PCSX2. Vector2 stores library paths and settings locally; removing a library entry does not delete the source file.

Browser mode stores game names and preferences in local storage. It cannot launch native apps or retain access to disc images. Browser ELF access is session-only.

## Vector Core

Open **Core Lab** and run the built-in diagnostic to execute a small MIPS program. It writes a color pattern into 32 MiB of RAM; Vector2 renders a custom 256 × 128 software framebuffer from address `0x10000`. The preview core loads little-endian ELF32/MIPS `PT_LOAD` segments into 32 MiB RAM and a 16 KiB scratchpad at `0x70000000`. It supports a subset of integer, branch-delay, load/store, LL/SC, HI/LO, and basic COP0 instructions; `SYNC`, `CACHE`, and `PREF` are treated as no-ops in this single-threaded model. Core Lab includes single-step execution, PC breakpoints, instruction decoding, and a live GPR inspector. Unsupported instructions and invalid memory accesses stop with a readable reason.

The lightweight core does **not** implement the PS2 Emotion Engine in full, BIOS services, the Graphics Synthesizer, VUs, IOP, audio, or CD/DVD hardware. It will not boot commercial PS2 games, including 2D titles. Use PCSX2 with your own BIOS and game files for actual game playback. The core lab is for diagnostics and simple compatible homebrew ELF executables.

The starter shelf shows illustrative titles only; no game data, BIOS, or copyrighted cover art is bundled. Turn off **Show sample titles** in Settings to hide them.

## Development checks

```sh
npm run typecheck
npm run test:engine
npm run build
```

The Releases page in the app lists changes for the current `0.1.1` engine preview.
