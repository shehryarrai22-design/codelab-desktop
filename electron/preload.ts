import { contextBridge, ipcRenderer } from "electron";

contextBridge.exposeInMainWorld("codeLab", {
  openFolder: () => ipcRenderer.invoke("dialog:openFolder"),
  openFile: () => ipcRenderer.invoke("dialog:openFile"),
  readDir: (folder: string) => ipcRenderer.invoke("fs:readDir", folder),
  readFile: (file: string) => ipcRenderer.invoke("fs:readFile", file),
  createFile: (folder: string, name: string) => ipcRenderer.invoke("fs:createFile", folder, name),
  createFolder: (folder: string, name: string) => ipcRenderer.invoke("fs:createFolder", folder, name),
  writeFile: (file: string, content: string) => ipcRenderer.invoke("fs:writeFile", file, content),
  searchFiles: (folder: string, query: string) => ipcRenderer.invoke("search:workspace", folder, query)
});
