import { contextBridge, ipcRenderer } from "electron";

contextBridge.exposeInMainWorld("codeLab", {
  openFolder: () => ipcRenderer.invoke("dialog:openFolder"),
  readDir: (folder: string) => ipcRenderer.invoke("fs:readDir", folder),
  readFile: (file: string) => ipcRenderer.invoke("fs:readFile", file),
  writeFile: (file: string, content: string) => ipcRenderer.invoke("fs:writeFile", file, content),
  searchFiles: (folder: string, query: string) => ipcRenderer.invoke("search:workspace", folder, query)
});
