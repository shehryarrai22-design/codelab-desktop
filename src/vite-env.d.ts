/// <reference types="vite/client" />
interface Window {
  codeLab?: {
    openFolder: () => Promise<string | null>;
    openFile: () => Promise<string | null>;
    readDir: (folder: string) => Promise<{ name: string; path: string; kind: "file" | "directory" }[]>;
    readFile: (file: string) => Promise<string>;
    createFile: (folder: string, name: string) => Promise<string>;
    createFolder: (folder: string, name: string) => Promise<string>;
    writeFile: (file: string, content: string) => Promise<boolean>;
    searchFiles: (folder: string, query: string) => Promise<{ name: string; path: string; line: number; preview: string }[]>;
  };
}
