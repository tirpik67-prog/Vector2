# Vector2

A React/Electron PS2 library and launcher with an experimental MIPS interpreter. It has only core functions so dont be suprised when something doesnt work!
## Desktop

Use Node.js 22.12+ and npm. From the project root:

1. Run `npm ci`.
2. Run `npm run build`.
3. Run `npx electron desktop.cjs`. The Electron runtime may download on first use.

For disc playback install PCSX2 separately and complete its first-run setup with your own BIOS dump. In Vector2, open Settings and choose your trusted PCSX2 executable. Use Add Games to select your own disc images, then select Play. PCSX2 opens in its own window. Configure graphics, audio and controllers in PCSX2. Keep Vector2 open to record session time.

The initial catalog, favorites and playtimes are examples. Disable sample games in Settings for a personal library. Files matching a sample title or disc serial can reuse the bundled cover. Removing an entry does not delete the source file. Covers sourced from https://github.com/xlenore/ps2-covers; artwork and marks belong to their respective owners. No game data or BIOS is bundled.

## Browser

`npm run dev` starts the web interface. Browser mode stores library metadata and preferences in local storage and can run the CPU diagnostic. It cannot launch native applications. Browser ELF access is session-only.

## Vector Core

Open Settings → Run diagnostic. A small hand-coded MIPS program writes a color pattern into RAM. The interpreter handles a subset of 32-bit MIPS integer instructions including branch delay slots and basic load/store operations. It loads little-endian ELF32 MIPS executable segments into 32 MiB of memory. The diagnostic canvas reads 256 × 128 words from address 0x10000; this is a custom test buffer, not a PS2 display. BREAK stops execution. Unsupported instructions and invalid memory accesses stop the diagnostic.

This core does not implement a complete R5900, the Graphics Synthesizer, VUs, IOP, audio, BIOS services or disc boot. Most PS2 homebrew and all commercial games require a full emulator. Imported ELF files target the experimental core; disc images target PCSX2.
