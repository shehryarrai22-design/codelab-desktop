import "./browser-fs";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import Editor, { loader } from "@monaco-editor/react";
import * as monaco from "monaco-editor";
import { emmetHTML } from "emmet-monaco-es";
import { configureEditorIntelligence } from "./editor-intelligence";
import EditorWorker from "monaco-editor/esm/vs/editor/editor.worker?worker";
import TypeScriptWorker from "monaco-editor/esm/vs/language/typescript/ts.worker?worker";
import { Activity, Bell, ChevronDown, ChevronRight, Code2, Command, FileCode2, FilePlus2, Files, Folder, FolderOpen, FolderPlus, GitBranch, Search, Settings2, TerminalSquare, X, Zap } from "lucide-react";
// Explicitly load Monaco's language workers in Vite. Without the TypeScript
// worker, IntelliSense may appear partially functional while semantic diagnostics
// (the Problems panel) remain empty.
(globalThis as any).MonacoEnvironment = {
  getWorker(_workerId: string, label: string) {
    if (label === "typescript" || label === "javascript") return new TypeScriptWorker();
    return new EditorWorker();
  },
};
loader.config({ monaco });
emmetHTML(monaco, ["html"]);


type Entry = { name: string; path: string; kind: "file" | "directory" };
type Tab = { name: string; path: string; content: string; dirty?: boolean; saveHandle?: any };
type SearchResult = { name: string; path: string; line: number; preview: string };
type EditorDiagnostic = { message: string; severity: number; startLineNumber: number; startColumn: number; endLineNumber: number; endColumn: number };
const starter = ["// Welcome to CodeLab", "// A focused workspace for building great things.", "", "function greet(name: string) {", '  return "Hello, " + name + "! Welcome to CodeLab."; ', "}", "", 'console.log(greet("developer"));', ""].join("\n");

export default function App() {
  const [root, setRoot] = useState<string | null>(null);
  const [entries, setEntries] = useState<Entry[]>([]);
  const [explorerFolder, setExplorerFolder] = useState<string | null>(null);
  const [tabs, setTabs] = useState<Tab[]>([{ name: "welcome.ts", path: "welcome.ts", content: starter }]);
  const [active, setActive] = useState("welcome.ts");
  const [sidebar, setSidebar] = useState("explorer");
  const [terminal, setTerminal] = useState(false);
  const [terminalOutput, setTerminalOutput] = useState("");
  const [terminalInput, setTerminalInput] = useState("");
  const [problemsOpen, setProblemsOpen] = useState(false);
  const [diagnostics, setDiagnostics] = useState<EditorDiagnostic[]>([]);
  const [editorInstance, setEditorInstance] = useState<any>(null);
  const [monacoInstance, setMonacoInstance] = useState<any>(null);
  const [status, setStatus] = useState("Ready");
  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState<SearchResult[]>([]);
  const [searching, setSearching] = useState(false);
  const [showNewFileInput, setShowNewFileInput] = useState(false);
  const [newFileName, setNewFileName] = useState("");
  const [showNewFolderInput, setShowNewFolderInput] = useState(false);
  const [newFolderName, setNewFolderName] = useState("");
  const current = tabs.find(t => t.path === active) ?? tabs[0];
  const errorCount = diagnostics.filter(item => item.severity === 8).length;
  const warningCount = diagnostics.filter(item => item.severity === 4).length;

  useEffect(() => {
    if (!editorInstance || !monacoInstance) return;
    let refreshTimer: ReturnType<typeof setTimeout> | undefined;
    const refreshDiagnostics = () => {
      const model = editorInstance.getModel();
      if (!model) { setDiagnostics([]); return; }
      // Read all Monaco markers, then select the active model. This avoids
      // missing diagnostics when a language worker publishes markers later.
      const expectedOwner = model.getLanguageId() === "typescript" || model.getLanguageId() === "typescriptreact"
        ? "typescript"
        : model.getLanguageId() === "javascript" || model.getLanguageId() === "javascriptreact"
          ? "javascript"
          : null;
      const markers = monacoInstance.editor.getModelMarkers({})
        .filter((marker: any) => {
          if (marker.resource?.toString() !== model.uri.toString()) return false;
          if (expectedOwner && marker.owner !== expectedOwner) return false;
          // JavaScript parser can leave a stale annotation warning on a .ts model.
          if (model.getLanguageId() === "typescript" &&
              marker.message?.includes("Type annotations can only be used in TypeScript files")) return false;
          return true;
        });
      setDiagnostics(markers.map((marker: any) => ({
        message: marker.message,
        severity: marker.severity,
        startLineNumber: marker.startLineNumber,
        startColumn: marker.startColumn,
        endLineNumber: marker.endLineNumber,
        endColumn: marker.endColumn,
      })));
    };
    const scheduleRefresh = () => {
      if (refreshTimer) clearTimeout(refreshTimer);
      refreshTimer = setTimeout(refreshDiagnostics, 300);
    };
    const model = editorInstance.getModel();
    refreshDiagnostics();
    const contentListener = model?.onDidChangeContent(scheduleRefresh);
    const markerListener = monacoInstance.editor.onDidChangeMarkers(scheduleRefresh);
    const modelListener = editorInstance.onDidChangeModel(() => {
      contentListener?.dispose();
      scheduleRefresh();
    });
    return () => {
      if (refreshTimer) clearTimeout(refreshTimer);
      contentListener?.dispose();
      markerListener.dispose();
      modelListener.dispose();
    };
  }, [editorInstance, monacoInstance, active]);


  useEffect(() => {
    if (!terminal) return;
    const api = (window as any).codeLab;
    if (!api?.startTerminal) {
      setTerminalOutput("The native terminal is available in the CodeLab desktop app.\\r\\nThe browser preview cannot run computer commands.\\r\\n");
      return;
    }
    let mounted = true;
    setTerminalOutput("Starting terminal...\\r\\n");
    const unsubscribe = api.onTerminalData((data: string) => {
      if (mounted) setTerminalOutput((old: string) => (old + data).slice(-50000));
    });
    api.startTerminal(root ?? undefined).catch((error: Error) => {
      if (mounted) setTerminalOutput((old: string) => old + "\\r\\nCould not start terminal: " + error.message + "\\r\\n");
    });
    return () => {
      mounted = false;
      unsubscribe?.();
      void api.stopTerminal?.();
    };
  }, [terminal]);

  async function sendTerminalCommand(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const command = terminalInput;
    if (!command.trim()) return;
    setTerminalInput("");
    setTerminalOutput(old => (old + "\\r\\n> " + command + "\\r\\n").slice(-50000));
    try {
      const api = (window as any).codeLab;
      if (!api?.writeTerminal) {
        setTerminalOutput(old => old + "Run commands in the CodeLab desktop app, not the browser preview.\\r\\n");
        return;
      }
      await api.writeTerminal(command);
    } catch (error) {
      setTerminalOutput(old => old + (error instanceof Error ? error.message : "Could not send command") + "\\r\\n");
    }
  }

  function goToDiagnostic(item: EditorDiagnostic) {
    if (!editorInstance) return;
    editorInstance.setPosition({ lineNumber: item.startLineNumber, column: item.startColumn });
    editorInstance.revealLineInCenter(item.startLineNumber);
    editorInstance.focus();
  }

  const language = useMemo(() => {
    const ext = current?.name.split(".").pop() ?? "";
    const map: Record<string, string> = { ts: "typescript", tsx: "typescript", js: "javascript", jsx: "javascript", mjs: "javascript", cjs: "javascript", py: "python", pyi: "python", html: "html", htm: "html", css: "css", scss: "scss", less: "less", json: "json", jsonc: "json", md: "markdown", mdx: "markdown", xml: "xml", svg: "xml", yaml: "yaml", yml: "yaml", sql: "sql", sh: "shell", bash: "shell", zsh: "shell", go: "go", rs: "rust", java: "java", c: "c", h: "cpp", cpp: "cpp", cc: "cpp", cs: "csharp", php: "php", rb: "ruby", dockerfile: "dockerfile" };
    return map[ext] ?? "plaintext";
  }, [current]);

  async function openFile() {
    if (!window.codeLab) { setStatus("Open this project in the CodeLab desktop app"); return; }
    const file = await window.codeLab.openFile();
    if (!file) return;
    const name = file.split(/[\\\\/]/).pop() ?? file;
    const content = await window.codeLab.readFile(file);
    setTabs(old => old.some(t => t.path === file) ? old.map(t => t.path === file ? { ...t, content } : t) : [...old, { name, path: file, content }]);
    setActive(file);
    setStatus("Opened " + name);
  }

  async function openFolder() {
    if (!window.codeLab) { setStatus("Open this project in the CodeLab desktop app"); return; }
    const folder = await window.codeLab.openFolder();
    if (folder) { setRoot(folder); setExplorerFolder(folder); setEntries(await window.codeLab.readDir(folder)); setStatus("Workspace opened"); setSidebar("explorer"); }
  }

  async function openEntry(entry: Entry | SearchResult) {
    if ("kind" in entry && entry.kind === "directory" && window.codeLab) {
      setExplorerFolder(entry.path);
      setEntries(await window.codeLab.readDir(entry.path));
      return;
    }
    if (!window.codeLab) return;
    const content = await window.codeLab.readFile(entry.path);
    setTabs(old => old.some(t => t.path === entry.path) ? old.map(t => t.path === entry.path ? { ...t, content } : t) : [...old, { name: entry.name, path: entry.path, content }]);
    setActive(entry.path);
    setSidebar("explorer");
    setStatus("Opened " + entry.name);
  }

  async function createNewFile() {
    const name = newFileName.trim();
    if (!name) { setStatus("Enter a file name"); return; }
    if (!explorerFolder) {
      const path = "untitled:" + name + ":" + Date.now();
      setTabs(old => [...old, { name, path, content: "" }]);
      setActive(path);
      setNewFileName("");
      setShowNewFileInput(false);
      setStatus("New file ready — use Save to choose where to store it");
      return;
    }
    if (!window.codeLab) { setStatus("File access is unavailable in this browser"); return; }
    try {
      const filePath = await window.codeLab.createFile(explorerFolder, name);
      const fileName = filePath.split(/[\\/]/).pop() ?? name;
      setEntries(await window.codeLab.readDir(explorerFolder));
      setTabs(old => [...old, { name: fileName, path: filePath, content: "" }]);
      setActive(filePath);
      setNewFileName("");
      setShowNewFileInput(false);
      setSidebar("explorer");
      setStatus("Created " + fileName);
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Could not create file");
    }
  }

  async function createNewFolder() {
    const name = newFolderName.trim();
    if (!name) { setStatus("Enter a folder name"); return; }
    if (!(window as any).codeLab?.createFolderAtLocation) { setStatus("Folder access requires a recent version of Chrome or Edge"); return; }
    setStatus("Choose where to create " + name + "...");
    try {
      const folder = await (window as any).codeLab.createFolderAtLocation(name);
      setRoot(folder);
      setExplorerFolder(folder);
      setEntries(await window.codeLab.readDir(folder));
      setSidebar("explorer");
      setNewFolderName("");
      setShowNewFolderInput(false);
      setStatus("Created and opened folder " + name);
    } catch (error) {
      if ((error as Error)?.name === "AbortError") { setStatus("Folder creation cancelled"); return; }
      setStatus(error instanceof Error ? error.message : "Could not create folder");
    }
  }

  function update(value?: string) {
    setTabs(old => old.map(t => t.path === active ? { ...t, content: value ?? "", dirty: true } : t));
  }

  async function save() {
    try {
      if (current.path.startsWith("untitled:")) {
        const picker = (window as any).showSaveFilePicker;
        if (!picker) { setStatus("Save As requires a recent version of Chrome or Edge"); return; }
        const handle = await picker.call(window, { suggestedName: current.name });
        const writable = await handle.createWritable();
        await writable.write(current.content);
        await writable.close();
        setTabs(old => old.map(t => t.path === active ? { ...t, path: "saved:" + handle.name + ":" + Date.now(), name: handle.name, saveHandle: handle, dirty: false } : t));
        setStatus("Saved " + handle.name);
      } else if (current.saveHandle) {
        const writable = await current.saveHandle.createWritable();
        await writable.write(current.content);
        await writable.close();
        setTabs(old => old.map(t => t.path === active ? { ...t, dirty: false } : t));
        setStatus("All changes saved");
      } else if (window.codeLab && current.path !== "welcome.ts") {
        await window.codeLab.writeFile(current.path, current.content);
        setTabs(old => old.map(t => t.path === active ? { ...t, dirty: false } : t));
        setStatus("All changes saved");
      } else setStatus("Use New File to create a file, then Save As to choose its location");
    } catch (error) {
      if ((error as Error)?.name === "AbortError") return;
      setStatus(error instanceof Error ? error.message : "Could not save file");
    }
  }

  useEffect(() => {
    function handleShortcut(event: KeyboardEvent) {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "o") {
        event.preventDefault();
        void openFile();
      }
    }
    window.addEventListener("keydown", handleShortcut);
    return () => window.removeEventListener("keydown", handleShortcut);
  }, []);

  async function runSearch() {
    if (!root || !window.codeLab || !searchQuery.trim()) { setSearchResults([]); return; }
    setSearching(true);
    try {
      const results = await window.codeLab.searchFiles(root, searchQuery);
      setSearchResults(results);
      setStatus(results.length ? results.length + " matches found" : "No matches found");
    } catch {
      setStatus("Search could not be completed");
    } finally { setSearching(false); }
  }

  return <div className="app-shell">
    <header className="titlebar">
      <div className="brand"><div className="brand-mark"><Code2 size={17} /></div><span>Code<span className="brand-accent">Lab</span></span><span className="edition">DESKTOP</span></div>
      <div className="top-center">Workspace <ChevronDown size={13} /><span className="muted">/ {root?.split(/[\\/]/).pop() ?? "Untitled project"}</span></div>
      <div className="top-actions"><button className="icon-button" onClick={openFile} title="Open File (Ctrl+O)"><FileCode2 size={16} /><span>Open File</span></button><button className="icon-button" onClick={() => setSidebar("search")} title="Search workspace"><Search size={16} /></button><button className="icon-button" onClick={() => setSidebar("settings")}><Settings2 size={16} /></button><div className="avatar">SR</div></div>
    </header>
    <div className="main-layout">
      <aside className="activitybar">
        <button className={sidebar === "explorer" ? "activity active" : "activity"} title="Explorer" onClick={() => setSidebar("explorer")}><Files /></button>
        <button className={sidebar === "search" ? "activity active" : "activity"} title="Search" onClick={() => setSidebar("search")}><Search /></button>
        <button className={sidebar === "source" ? "activity active" : "activity"} title="Source control" onClick={() => setSidebar("source")}><GitBranch /></button>
        <div className="activity-spacer" /><button className="activity"><Zap /></button><button className="activity" onClick={() => setSidebar("settings")}><Settings2 /></button>
      </aside>
      <aside className="sidebar">
        <div className="side-heading"><span>{sidebar.toUpperCase()}</span><div className="side-heading-actions">{sidebar === "explorer" && <><button className="subtle-icon" onClick={() => { setShowNewFileInput(true); setNewFileName(""); }} title="New File"><FilePlus2 size={15} /></button><button className="subtle-icon" onClick={() => { setShowNewFolderInput(true); setNewFolderName(""); }} title="New Folder"><FolderPlus size={15} /></button></>}<button className="subtle-icon" onClick={sidebar === "search" ? runSearch : openFolder} title={sidebar === "search" ? "Search" : "Open Folder"}><FolderOpen size={15} /></button></div></div>
        {sidebar === "explorer" ? <>
          <div className="section-label"><ChevronDown size={13} />{root?.split(/[\\/]/).pop() ?? "NO FOLDER OPEN"}</div>
          {showNewFolderInput && <div style={{ display: "flex", gap: 6, padding: "8px 10px" }}><input autoFocus value={newFolderName} onChange={e => setNewFolderName(e.target.value)} placeholder="Enter folder name..." aria-label="New folder name" style={{ minWidth: 0, width: "100%", background: "#20212a", color: "#fff", border: "1px solid #6c63ff", borderRadius: 5, padding: "6px 8px", outline: "none" }} onKeyDown={e => { if (e.key === "Enter") { e.preventDefault(); void createNewFolder(); } if (e.key === "Escape") setShowNewFolderInput(false); }} /><button type="button" className="primary-button" style={{ marginTop: 0, padding: "6px 10px", whiteSpace: "nowrap" }} title="Create folder" onClick={() => { void createNewFolder(); }}>Create</button><button type="button" className="subtle-icon" title="Cancel" onClick={() => { setShowNewFolderInput(false); setStatus("Folder creation cancelled"); }}><X size={15} /></button></div>}
          {showNewFileInput && <form onSubmit={e => { e.preventDefault(); void createNewFile(); }} style={{ display: "flex", gap: 6, padding: "8px 10px" }}><input autoFocus value={newFileName} onChange={e => setNewFileName(e.target.value)} placeholder="Enter file name..." aria-label="New file name" style={{ minWidth: 0, width: "100%", background: "#20212a", color: "#fff", border: "1px solid #6c63ff", borderRadius: 5, padding: "6px 8px", outline: "none" }} onKeyDown={e => { if (e.key === "Escape") setShowNewFileInput(false); }} /><button type="submit" className="subtle-icon" title="Create file"><FilePlus2 size={15} /></button><button type="button" className="subtle-icon" title="Cancel" onClick={() => setShowNewFileInput(false)}><X size={15} /></button></form>}
          {entries.length ? entries.map(e => <button className="file-row" key={e.path} onClick={() => openEntry(e)}>{e.kind === "directory" ? <Folder className="folder-icon" size={15} /> : <FileCode2 className="file-icon" size={15} />}<span>{e.name}</span></button>) : <div className="empty-explorer"><div className="empty-icon"><FolderOpen size={23} /></div><p>Your workspace starts here.</p><span>Open a folder to explore your project files.</span><button className="primary-button" onClick={openFolder}>Open Folder</button></div>}
        </> : sidebar === "search" ? <div className="search-pane">
          <label className="search-label" htmlFor="workspace-search">SEARCH IN FILES</label>
          <div className="search-input-wrap"><Search size={14} /><input id="workspace-search" value={searchQuery} onChange={e => setSearchQuery(e.target.value)} onKeyDown={e => { if (e.key === "Enter") void runSearch(); }} placeholder="Search text in workspace..." /></div>
          <button className="search-action" onClick={runSearch} disabled={searching || !root}>{searching ? "Searching..." : "Search"}</button>
          {!root && <p className="search-note">Open a folder first to search its files.</p>}
          {root && searchResults.length === 0 && searchQuery && !searching && <p className="search-note">No results yet. Press Enter or Search.</p>}
          <div className="search-results">{searchResults.map((result, index) => <button className="search-result" key={result.path + result.line + index} onClick={() => openEntry(result)}><span className="result-file"><FileCode2 size={13} />{result.name}<small>:{result.line}</small></span><span className="result-path">{result.path.replace(root ?? "", ".")}</span><span className="result-preview">{result.preview}</span></button>)}</div>
          {searchResults.length === 200 && <p className="search-note">Showing the first 200 matches.</p>}
        </div> : <div className="empty-explorer"><div className="empty-icon"><Command size={22} /></div><p>{sidebar === "source" ? "Source control" : "Editor settings"}</p><span>More features are coming soon.</span></div>}
      </aside>
      <main className="editor-area">
        <div className="tabs-bar">{tabs.map(t => <div key={t.path} className={active === t.path ? "tab active-tab" : "tab"} onClick={() => setActive(t.path)}><FileCode2 size={14} /><span>{t.name}</span>{t.dirty && <i className="dirty-dot" />}<button className="tab-close" onClick={ev => { ev.stopPropagation(); const next = tabs.filter(x => x.path !== t.path); setTabs(next.length ? next : [{ name: "welcome.ts", path: "welcome.ts", content: starter }]); if (active === t.path) setActive(next[0]?.path ?? "welcome.ts"); }}><X size={13} /></button></div>)}<div className="tab-fill" /><button className="save-button" onClick={save}>Save</button></div>
        <div className="breadcrumb"><span>{root?.split(/[\\/]/).pop() ?? "codelab"}</span><ChevronRight size={13} /><FileCode2 size={13} /><span>{current?.name}</span></div>
        <div className="editor-wrap"><Editor height="100%" language={language} theme="vs-dark" value={current?.content ?? ""} onChange={update} onMount={(editor, monaco) => { configureEditorIntelligence(monaco); setEditorInstance(editor); setMonacoInstance(monaco); }} options={{ minimap: { enabled: true }, fontSize: 14, fontFamily: "'JetBrains Mono','Cascadia Code',monospace", fontLigatures: true, padding: { top: 20 }, smoothScrolling: true, cursorBlinking: "smooth", scrollBeyondLastLine: false, automaticLayout: true, quickSuggestions: { other: true, comments: false, strings: true }, quickSuggestionsDelay: 80, suggestOnTriggerCharacters: true, acceptSuggestionOnEnter: "on", tabCompletion: "on", wordBasedSuggestions: "currentDocument", suggestSelection: "first", parameterHints: { enabled: true }, autoIndent: "full", autoClosingBrackets: "always", autoClosingQuotes: "always", autoSurround: "languageDefined", formatOnPaste: true, formatOnType: true, bracketPairColorization: { enabled: true }, guides: { bracketPairs: true, indentation: true }, acceptSuggestionOnCommitCharacter: true, snippetSuggestions: "top", suggest: { preview: true, showWords: true, showSnippets: true, showFunctions: true, showMethods: true, showVariables: true, showProperties: true, showClasses: true, showModules: true, showKeywords: true, showValues: true, showConstants: true, showFiles: true, showFolders: true, showReferences: true, showTypeParameters: true } }} /></div>
        {problemsOpen && <div className="terminal-panel" style={{ height: 190, minHeight: 150, overflow: "auto" }}><div className="terminal-heading">PROBLEMS <span style={{ marginLeft: 10, color: "#a1a1aa", fontWeight: 400 }}>{errorCount} errors · {warningCount} warnings</span><button className="subtle-icon push" onClick={() => setProblemsOpen(false)}><X size={15} /></button></div><div style={{ padding: "6px 12px" }}>{diagnostics.length === 0 ? <div style={{ color: "#9ca3af", padding: "18px 8px", textAlign: "center" }}>No problems detected in this file.</div> : diagnostics.map((item, index) => <button key={`${item.startLineNumber}-${item.startColumn}-${index}`} onClick={() => goToDiagnostic(item)} style={{ display: "flex", alignItems: "center", gap: 9, width: "100%", border: 0, borderRadius: 4, padding: "6px 8px", background: "transparent", color: "#d4d4d8", textAlign: "left", cursor: "pointer" }}><span style={{ color: item.severity === 8 ? "#f87171" : item.severity === 4 ? "#fbbf24" : "#60a5fa", flexShrink: 0 }}>{item.severity === 8 ? "●" : item.severity === 4 ? "▲" : "ⓘ"}</span><span style={{ flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{item.message}</span><span style={{ color: "#9ca3af", fontSize: 11, flexShrink: 0 }}>Ln {item.startLineNumber}, Col {item.startColumn}</span></button>)}</div></div>}
        {terminal && <div className="terminal-panel terminal-live"><div className="terminal-heading">TERMINAL <span className="terminal-shell-label">LOCAL SHELL</span><button className="subtle-icon push" onClick={() => setTerminal(false)} title="Close terminal"><X size={15} /></button></div><pre className="terminal-output">{terminalOutput || "Starting terminal..."}</pre><form className="terminal-input-row" onSubmit={sendTerminalCommand}><span className="prompt">&gt;</span><input autoComplete="off" spellCheck={false} value={terminalInput} onChange={e => setTerminalInput(e.target.value)} placeholder="Type a command and press Enter..." aria-label="Terminal command" /><button type="submit" disabled={!terminalInput.trim()}>Run</button></form></div>}
        <div className="panel-toggle"><button onClick={() => { setTerminal(!terminal); setProblemsOpen(false); }}><TerminalSquare size={14} /> Terminal</button><button onClick={() => { setProblemsOpen(!problemsOpen); setTerminal(false); }}><Activity size={14} /> Problems {diagnostics.length > 0 && <span style={{ marginLeft: 4, color: errorCount ? "#f87171" : "#fbbf24" }}>{diagnostics.length}</span>}</button></div>
      </main>
    </div>
    <footer className="statusbar"><div className="status-left"><span><GitBranch size={13} /> main</span><span><Activity size={13} /> {errorCount} errors</span></div><div className="status-right"><span>{status}</span><span>UTF-8</span><span>{language}</span><span>Ln 1, Col 1</span><Bell size={13} /></div></footer>
  </div>;
}
