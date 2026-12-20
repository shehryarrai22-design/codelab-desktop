import { contextBridge, ipcRenderer } from "electron";

contextBridge.exposeInMainWorld("codeLab", {
  openFolder: () => ipcRenderer.invoke("dialog:openFolder"),
  openFile: () => ipcRenderer.invoke("dialog:openFile"),
  readDir: (folder: string) => ipcRenderer.invoke("fs:readDir", folder),
  readFile: (file: string) => ipcRenderer.invoke("fs:readFile", file),
  createFile: (folder: string, name: string) => ipcRenderer.invoke("fs:createFile", folder, name),
  createFolder: (folder: string, name: string) => ipcRenderer.invoke("fs:createFolder", folder, name),
  writeFile: (file: string, content: string) => ipcRenderer.invoke("fs:writeFile", file, content),
  searchFiles: (folder: string, query: string) => ipcRenderer.invoke("search:workspace", folder, query),
  startTerminal: (cwd?: string) => ipcRenderer.invoke("terminal:start", cwd),
  writeTerminal: (input: string) => ipcRenderer.invoke("terminal:write", input),
  stopTerminal: () => ipcRenderer.invoke("terminal:stop"),
  onTerminalData: (callback: (data: string) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, data: string) => callback(data);
    ipcRenderer.on("terminal:data", listener);
    return () => ipcRenderer.removeListener("terminal:data", listener);
  }
});
