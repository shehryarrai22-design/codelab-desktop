import { app, BrowserWindow, dialog, ipcMain } from "electron";
import { promises as fs } from "node:fs";
import path from "node:path";
const isDev = !app.isPackaged;
function createWindow() {
  const win = new BrowserWindow({width:1440,height:920,minWidth:980,minHeight:640,backgroundColor:"#101114",title:"CodeLab",webPreferences:{preload:path.join(__dirname,"preload.js"),contextIsolation:true,nodeIntegration:false,sandbox:true}});
  if (isDev) win.loadURL("http://127.0.0.1:5173"); else win.loadFile(path.join(__dirname,"../dist/index.html"));
}
ipcMain.handle("dialog:openFolder",async()=>{const r=await dialog.showOpenDialog({properties:["openDirectory"]});return r.canceled?null:r.filePaths[0]??null;});
ipcMain.handle("fs:readDir",async(_e,folder:string)=>{const entries=await fs.readdir(folder,{withFileTypes:true});return entries.map(x=>({name:x.name,path:path.join(folder,x.name),kind:x.isDirectory()?"directory":"file"}));});
ipcMain.handle("fs:readFile",async(_e,file:string)=>fs.readFile(file,"utf8"));
ipcMain.handle("fs:writeFile",async(_e,file:string,content:string)=>{await fs.writeFile(file,content,"utf8");return true;});
app.whenReady().then(()=>{createWindow();app.on("activate",()=>{if(BrowserWindow.getAllWindows().length===0)createWindow();});});
app.on("window-all-closed",()=>{if(process.platform!=="darwin")app.quit();});