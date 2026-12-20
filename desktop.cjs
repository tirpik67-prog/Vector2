const { app, BrowserWindow, ipcMain, dialog } = require("electron");
const path = require("node:path");
const fs = require("node:fs");
const { spawn } = require("node:child_process");
const { randomUUID } = require("node:crypto");

let win;
const GAME_TYPES = ["iso", "bin", "chd", "cso", "elf", "gz", "img", "mdf", "zso"];
const MAX_ELF_BYTES = 32 * 1024 * 1024;

function readLibrary(file) {
  try {
    const value = JSON.parse(fs.readFileSync(file, "utf8"));
    return {
      player: typeof value.player === "string" ? value.player : "",
      files: value.files && typeof value.files === "object"
        ? Object.fromEntries(Object.entries(value.files).filter(([, filePath]) => typeof filePath === "string"))
        : {},
    };
  } catch (error) {
    if (error.code !== "ENOENT") console.warn("Could not read Vector2 library; starting empty.", error);
    return { player: "", files: {} };
  }
}

app.whenReady().then(() => {
  const store = path.join(app.getPath("userData"), "library.json");
  const state = readLibrary(store);
  const save = () => {
    const temporary = `${store}.tmp`;
    fs.writeFileSync(temporary, JSON.stringify(state, null, 2), "utf8");
    fs.renameSync(temporary, store);
  };
  const lookup = (id) => {
    if (typeof id !== "string" || !Object.hasOwn(state.files, id)) {
      throw new Error("Re-import this game first.");
    }
    return state.files[id];
  };
  const describe = (id, file) => ({
    id,
    name: path.basename(file),
    extension: path.extname(file).slice(1).toLowerCase(),
    missing: !fs.existsSync(file),
  });

  ipcMain.handle("player", async (_, pick) => {
    if (pick) {
      const result = await dialog.showOpenDialog(win, {
        title: "Select your trusted PCSX2 executable",
        properties: ["openFile"],
      });
      if (!result.canceled && result.filePaths[0]) {
        const file = result.filePaths[0];
        if (!/pcsx2/i.test(path.basename(file))) throw new Error("Select a PCSX2 executable.");
        state.player = file;
        save();
      }
    }
    if (state.player && !fs.existsSync(state.player)) {
      state.player = "";
      save();
    }
    return state.player ? path.basename(state.player) : "";
  });

  ipcMain.handle("library", () =>
    Object.entries(state.files).map(([id, file]) => describe(id, file)),
  );

  ipcMain.handle("add", async () => {
    const result = await dialog.showOpenDialog(win, {
      title: "Add games to your library",
      properties: ["openFile", "multiSelections"],
      filters: [{ name: "PS2 games and ELF homebrew", extensions: GAME_TYPES }],
    });
    if (result.canceled) return [];

    const added = [];
    for (const file of result.filePaths) {
      const extension = path.extname(file).slice(1).toLowerCase();
      if (!GAME_TYPES.includes(extension)) continue;
      const id = Object.keys(state.files).find((key) => state.files[key] === file) || randomUUID();
      state.files[id] = file;
      added.push(describe(id, file));
    }
    if (added.length) save();
    return added;
  });

  ipcMain.handle("elf", (_, id) => {
    const file = lookup(id);
    const stat = fs.statSync(file);
    if (path.extname(file).toLowerCase() !== ".elf" || stat.size > MAX_ELF_BYTES) {
      throw new Error("Expected a MIPS ELF file no larger than 32 MiB.");
    }
    const bytes = fs.readFileSync(file);
    return Uint8Array.from(bytes).buffer;
  });

  ipcMain.handle("launch", (_, id) => new Promise((resolve, reject) => {
    const file = lookup(id);
    if (path.extname(file).toLowerCase() === ".elf") {
      return reject(new Error("ELF files run in Core Lab; disc images launch through PCSX2."));
    }
    if (!state.player || !fs.existsSync(state.player) || !fs.existsSync(file)) {
      return reject(new Error("Check that PCSX2 and the game file are still available."));
    }

    const child = spawn(state.player, ["-batch", file], {
      stdio: "ignore",
      windowsHide: false,
      detached: process.platform !== "win32",
    });
    const onError = (error) => reject(error);
    child.once("error", onError);
    child.once("spawn", () => {
      child.removeListener("error", onError);
      child.on("error", (error) => console.error("PCSX2 process error:", error));
      if (process.platform !== "win32") child.unref();
      resolve(true);
    });
  }));

  function openWindow() {
    if (win && !win.isDestroyed()) {
      win.focus();
      return;
    }
    win = new BrowserWindow({
      width: 1440,
      height: 960,
      minWidth: 820,
      minHeight: 580,
      autoHideMenuBar: true,
      backgroundColor: "#0b0d12",
      webPreferences: {
        preload: path.join(__dirname, "preload.cjs"),
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false,
      },
    });
    win.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
    win.webContents.on("will-navigate", (event) => event.preventDefault());
    win.on("closed", () => { win = null; });
    win.loadFile(path.join(__dirname, "dist", "index.html"));
  }

  openWindow();
  app.on("activate", openWindow);
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});
