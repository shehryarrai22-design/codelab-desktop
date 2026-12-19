type AnyHandle = any;

const handles = new Map<string, AnyHandle>();

function browserApi() {
  return window as any;
}

function pathFor(parent: string, name: string) {
  return parent ? parent + "/" + name : name;
}

function remember(path: string, handle: AnyHandle) {
  handles.set(path, handle);
  return path;
}

async function getDirectory(path: string): Promise<AnyHandle> {
  const handle = handles.get(path);
  if (!handle || handle.kind !== "directory") throw new Error("Folder is no longer available. Open the folder again.");
  return handle;
}

async function getFile(path: string): Promise<AnyHandle> {
  const handle = handles.get(path);
  if (!handle || handle.kind !== "file") throw new Error("File is no longer available. Open it again.");
  return handle;
}

async function readDir(path: string) {
  const directory = await getDirectory(path);
  const entries: { name: string; path: string; kind: "file" | "directory" }[] = [];
  for await (const [name, handle] of directory.entries()) {
    const childPath = pathFor(path, name);
    remember(childPath, handle);
    entries.push({ name, path: childPath, kind: handle.kind === "directory" ? "directory" : "file" });
  }
  return entries.sort((a, b) => a.kind === b.kind ? a.name.localeCompare(b.name) : a.kind === "directory" ? -1 : 1);
}

async function readFile(path: string) {
  const handle = await getFile(path);
  const file = await handle.getFile();
  return file.text();
}

async function createFile(folder: string, name: string) {
  const clean = name.trim();
  if (!clean || clean === "." || clean === ".." || /[\/\\<>:"|?*\x00-\x1f]/.test(clean)) {
    throw new Error("Enter a valid file name without folder paths or special characters");
  }
  const directory = await getDirectory(folder);
  try {
    await directory.getFileHandle(clean);
    throw new Error("A file with that name already exists");
  } catch (error) {
    if (error instanceof Error && error.message === "A file with that name already exists") throw error;
  }
  const handle = await directory.getFileHandle(clean, { create: true });
  return remember(pathFor(folder, clean), handle);
}

async function createFolder(parent: string, name: string) {
  const clean = name.trim();
  if (!clean || clean === "." || clean === ".." || /[\\/\\\\<>:"|?*\\x00-\\x1f]/.test(clean)) {
    throw new Error("Enter a valid folder name without paths or special characters");
  }
  const directory = await getDirectory(parent);
  // Create directly instead of doing a separate existence check.
  const handle = await directory.getDirectoryHandle(clean, { create: true });
  return remember(pathFor(parent, clean), handle);
}
async function writeFile(path: string, content: string) {
  const handle = await getFile(path);
  const writable = await handle.createWritable();
  await writable.write(content);
  await writable.close();
  return true;
}

async function openFolder() {
  const picker = browserApi().showDirectoryPicker;
  if (!picker) throw new Error("Folder access requires a recent version of Chrome or Edge.");
  const handle = await picker.call(window, { mode: "readwrite" });
  handles.clear();
  remember(handle.name, handle);
  return handle.name;
}

async function createFolderAtLocation(name: string) {
  const clean = name.trim();
  if (!clean || clean === "." || clean === ".." || /[\\/<>:"|?*\\x00-\\x1f]/.test(clean)) {
    throw new Error("Enter a valid folder name without paths or special characters");
  }
  const picker = browserApi().showDirectoryPicker;
  if (!picker) throw new Error("Folder access requires a recent version of Chrome or Edge.");
  const parent = await picker.call(window, { mode: "readwrite" });
  const folder = await parent.getDirectoryHandle(clean, { create: true });
  handles.clear();
  remember(clean, folder);
  return clean;
}

async function openFile() {
  const picker = browserApi().showOpenFilePicker;
  if (!picker) throw new Error("File access requires a recent version of Chrome or Edge.");
  const selected = await picker.call(window, { multiple: false });
  const handle = selected[0];
  if (!handle) return null;
  remember(handle.name, handle);
  return handle.name;
}

async function searchFiles(folder: string, query: string) {
  const term = query.trim().toLocaleLowerCase();
  const results: { name: string; path: string; line: number; preview: string }[] = [];
  const ignored = new Set([".git", "node_modules", "dist", "release", ".next", "coverage"]);

  async function walk(directory: AnyHandle, directoryPath: string): Promise<void> {
    if (results.length >= 200) return;
    for await (const [name, handle] of directory.entries()) {
      if (results.length >= 200) break;
      const childPath = pathFor(directoryPath, name);
      remember(childPath, handle);
      if (handle.kind === "directory") {
        if (!ignored.has(name)) await walk(handle, childPath);
        continue;
      }
      try {
        const file = await handle.getFile();
        if (file.size > 1024 * 1024) continue;
        const content = await file.text();
        if (content.includes("\u0000")) continue;
        const lines = content.split(/\r?\n/);
        for (let i = 0; i < lines.length && results.length < 200; i++) {
          if (lines[i].toLocaleLowerCase().includes(term)) {
            results.push({ name, path: childPath, line: i + 1, preview: lines[i].trim().slice(0, 180) });
          }
        }
      } catch { /* Ignore files the browser cannot read. */ }
    }
  }

  const directory = await getDirectory(folder);
  await walk(directory, folder);
  return results;
}

if (!window.codeLab && browserApi().showDirectoryPicker && browserApi().showOpenFilePicker) {
  window.codeLab = { openFolder, openFile, readDir, readFile, createFile, createFolder, createFolderAtLocation, writeFile, searchFiles };
}
