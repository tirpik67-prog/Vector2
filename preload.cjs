const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("desktop", {
  player: (pick) => ipcRenderer.invoke("player", pick),
  add: () => ipcRenderer.invoke("add"),
  library: () => ipcRenderer.invoke("library"),
  launch: (id) => ipcRenderer.invoke("launch", id),
  elf: (id) => ipcRenderer.invoke("elf", id),
});
