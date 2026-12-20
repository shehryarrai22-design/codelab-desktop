import { app, BrowserWindow, dialog, ipcMain } from "electron";
import { promises as fs } from "node:fs";
import path from "node:path";
import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";

const isDev = !app.isPackaged;
const ignoredDirectories = new Set([".git", "node_modules", "dist", "release", ".next", "coverage"]);
let terminalProcess: ChildProcessWithoutNullStreams | null = null;

function createWindow() {
  const win = new BrowserWindow({
    width: 1440, height: 920, minWidth: 980, minHeight: 640,
    backgroundColor: "#101114",
    title: "CodeLab",
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true, nodeIntegration: false, sandbox: true
    }
  });
  if (isDev) win.loadURL("http://127.0.0.1:5173");
  else win.loadFile(path.join(__dirname, "../dist/index.html"));
}

ipcMain.handle("dialog:openFile", async () => {
  const r = await dialog.showOpenDialog({ properties: ["openFile"] });
  return r.canceled ? null : r.filePaths[0] ?? null;
});

ipcMain.handle("dialog:openFolder", async () => {
  const r = await dialog.showOpenDialog({ properties: ["openDirectory"] });
  return r.canceled ? null : r.filePaths[0] ?? null;
});

ipcMain.handle("fs:readDir", async (_e, folder: string) => {
  const entries = await fs.readdir(folder, { withFileTypes: true });
  return entries.map(x => ({
    name: x.name, path: path.join(folder, x.name),
    kind: x.isDirectory() ? "directory" : "file"
  }));
});

ipcMain.handle("fs:createFile", async (_e, folder: string, name: string) => {
  if (typeof folder !== "string" || typeof name !== "string") throw new Error("Invalid file details");
  const trimmed = name.trim();
  if (!trimmed || trimmed === "." || trimmed === ".." || /[\\\\/<>:"|?*\\x00-\\x1f]/.test(trimmed)) {
    throw new Error("Enter a valid file name without folder paths or special characters");
  }
  const root = path.resolve(folder);
  const filePath = path.resolve(root, trimmed);
  if (path.dirname(filePath) !== root) throw new Error("File must be created inside the open folder");
  await fs.writeFile(filePath, "", { encoding: "utf8", flag: "wx" });
  return filePath;
});

ipcMain.handle("fs:createFolder", async (_e, folder: string, name: string) => {
  if (typeof folder !== "string" || typeof name !== "string") throw new Error("Invalid folder details");
  const trimmed = name.trim();
  if (!trimmed || trimmed === "." || trimmed === ".." || /[\\\\/<>:"|?*\\x00-\\x1f]/.test(trimmed)) {
    throw new Error("Enter a valid folder name without paths or special characters");
  }
  const root = path.resolve(folder);
  const folderPath = path.resolve(root, trimmed);
  if (path.dirname(folderPath) !== root) throw new Error("Folder must be created inside the open folder");
  await fs.mkdir(folderPath);
  return folderPath;
});

ipcMain.handle("fs:readFile", async (_e, file: string) => fs.readFile(file, "utf8"));
ipcMain.handle("fs:writeFile", async (_e, file: string, content: string) => {
  await fs.writeFile(file, content, "utf8");
  return true;
});

ipcMain.handle("search:workspace", async (_e, folder: string, query: string) => {
  if (typeof folder !== "string" || typeof query !== "string") return [];
  const term = query.trim().toLocaleLowerCase();
  if (!term || term.length > 200) return [];
  const root = path.resolve(folder);
  const results: { name: string; path: string; line: number; preview: string }[] = [];

  async function walk(directory: string): Promise<void> {
    if (results.length >= 200) return;
    let entries;
    try { entries = await fs.readdir(directory, { withFileTypes: true }); }
    catch { return; }

    for (const entry of entries) {
      if (results.length >= 200) break;
      if (entry.isDirectory()) {
        if (!ignoredDirectories.has(entry.name)) await walk(path.join(directory, entry.name));
        continue;
      }
      if (!entry.isFile()) continue;
      const filePath = path.resolve(directory, entry.name);
      if (!filePath.startsWith(root + path.sep)) continue;
      try {
        const stat = await fs.stat(filePath);
        if (stat.size > 1024 * 1024) continue;
        const content = await fs.readFile(filePath, "utf8");
        if (content.includes("\u0000")) continue;
        const lines = content.split(/\r?\n/);
        for (let i = 0; i < lines.length && results.length < 200; i++) {
          if (lines[i].toLocaleLowerCase().includes(term)) {
            results.push({
              name: entry.name, path: filePath, line: i + 1,
              preview: lines[i].trim().slice(0, 180)
            });
          }
        }
      } catch { /* Skip unreadable or non-text files. */ }
    }
  }

  await walk(root);
  return results;
});


ipcMain.handle("terminal:start", async (event, requestedCwd?: string) => {
  if (terminalProcess && !terminalProcess.killed) terminalProcess.kill();
  const cwd = requestedCwd && path.isAbsolute(requestedCwd) ? requestedCwd : app.getPath("home");
  const shell = process.platform === "win32"
    ? (process.env.ComSpec || "cmd.exe")
    : (process.env.SHELL || "/bin/bash");
  const args = process.platform === "win32" ? ["/Q", "/K"] : ["--noprofile", "--norc", "-i"];
  const child = spawn(shell, args, {
    cwd, env: process.env, stdio: "pipe",
    windowsHide: true
  });
  terminalProcess = child;
  const send = (channel: string, value: string) => {
    if (!event.sender.isDestroyed()) event.sender.send(channel, value);
  };
  child.stdout.on("data", chunk => send("terminal:data", chunk.toString()));
  child.stderr.on("data", chunk => send("terminal:data", chunk.toString()));
  child.on("error", error => send("terminal:data", "\\r\\nTerminal error: " + error.message + "\\r\\n"));
  child.on("exit", code => {
    send("terminal:data", "\\r\\n[Process exited" + (code === null ? "" : " with code " + code) + "]\\r\\n");
    if (terminalProcess === child) terminalProcess = null;
  });
  return { pid: child.pid, cwd };
});

ipcMain.handle("terminal:write", async (_event, input: string) => {
  if (!terminalProcess || terminalProcess.killed || !terminalProcess.stdin.writable) {
    throw new Error("Terminal is not running");
  }
  terminalProcess.stdin.write(input + (process.platform === "win32" ? "\\r\\n" : "\\n"));
  return true;
});

ipcMain.handle("terminal:stop", async () => {
  if (terminalProcess && !terminalProcess.killed) terminalProcess.kill();
  terminalProcess = null;
  return true;
});

app.whenReady().then(() => {
  createWindow();
  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});
app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});
