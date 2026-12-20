const { app, BrowserWindow, ipcMain, dialog } = require("electron");
const path = require("node:path"),
  fs = require("node:fs"),
  { spawn } = require("node:child_process");
let win;
app.whenReady().then(() => {
  const store = path.join(app.getPath("userData"), "library.json");
  let state = { player: "", files: {} };
  if (fs.existsSync(store)) state = JSON.parse(fs.readFileSync(store, "utf8"));
  const save = () => fs.writeFileSync(store, JSON.stringify(state));
  const types = ["iso", "bin", "chd", "cso", "elf", "gz", "img", "mdf", "zso"];
  ipcMain.handle("player", async (_, pick) => {
    if (pick) {
      const r = await dialog.showOpenDialog(win, {
        title: "Select your trusted PCSX2 executable",
        properties: ["openFile"],
      });
      if (!r.canceled) {
        const file = r.filePaths[0];
        if (!/pcsx2/i.test(path.basename(file)))
          throw Error("Select a PCSX2 executable");
        state.player = file;
        save();
      }
    }
    return path.basename(state.player);
  });
  ipcMain.handle("add", async () => {
    const r = await dialog.showOpenDialog(win, {
      properties: ["openFile", "multiSelections"],
      filters: [{ name: "PS2 games", extensions: types }],
    });
    const result = [];
    for (const file of r.filePaths) {
      if (!types.includes(path.extname(file).slice(1).toLowerCase())) continue;
      const id =
        Object.keys(state.files).find((k) => state.files[k] === file) ||
        require("node:crypto").randomUUID();
      state.files[id] = file;
      result.push({ id, name: path.basename(file) });
    }
    save();
    return result;
  });
  const lookup = (id) => {
    if (!Object.hasOwn(state.files, id))
      throw Error("Re-import this game first.");
    return state.files[id];
  };
  ipcMain.handle("elf", (_, id) => {
    const f = lookup(id);
    if (!/\.elf$/i.test(f) || fs.statSync(f).size > 33554432)
      throw Error("Expected an ELF under 32 MiB");
    return Uint8Array.from(fs.readFileSync(f)).buffer;
  });
  ipcMain.handle(
    "launch",
    (_, id) =>
      new Promise((resolve, reject) => {
        const f = lookup(id);
        if (!state.player || !fs.existsSync(f))
          return reject(Error("Check your PCSX2 and game paths."));
        const child = spawn(state.player, ["-batch", "--", f], {
          stdio: "ignore",
        });
        child.once("error", reject);
        child.once("exit", (code) =>
          code
            ? reject(Error("PCSX2 exited with code " + code))
            : resolve(true),
        );
      }),
  );
  function open() {
    win = new BrowserWindow({
      width: 1440,
      height: 960,
      minWidth: 820,
      minHeight: 580,
      autoHideMenuBar: true,
      backgroundColor: "#0c0e12",
      webPreferences: {
        preload: path.join(__dirname, "preload.cjs"),
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false,
      },
    });
    win.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
    win.webContents.on("will-navigate", (e) => e.preventDefault());
    win.loadFile("dist/index.html");
  }
  open();
  app.on("activate", () => {
    if (!BrowserWindow.getAllWindows().length) open();
  });
});
app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});
