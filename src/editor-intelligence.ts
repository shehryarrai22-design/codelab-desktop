// CodeLab editor intelligence configuration.
// Monaco provides its TypeScript/JavaScript language service and built-in
// HTML, CSS, and JSON completion providers. This file configures those
// services and adds focused Python completions and useful code snippets.

export function configureEditorIntelligence(monaco: any) {
  const ts = monaco.languages.typescript;
  const compilerOptions = {
    target: ts.ScriptTarget.ES2022,
    allowNonTsExtensions: true,
    allowJs: true,
    checkJs: true,
    noEmit: true,
    strict: true,
    esModuleInterop: true,
    module: ts.ModuleKind.ESNext,
    moduleResolution: ts.ModuleResolutionKind.NodeJs,
    jsx: ts.JsxEmit.ReactJSX,
    allowSyntheticDefaultImports: true,
  };

  ts.typescriptDefaults.setCompilerOptions(compilerOptions);
  ts.javascriptDefaults.setCompilerOptions(compilerOptions);
  ts.typescriptDefaults.setEagerModelSync(true);
  ts.javascriptDefaults.setEagerModelSync(true);
  ts.typescriptDefaults.setDiagnosticsOptions({
    noSemanticValidation: false,
    noSyntaxValidation: false,
    noSuggestionDiagnostics: false,
  });
  ts.javascriptDefaults.setDiagnosticsOptions({
    noSemanticValidation: false,
    noSyntaxValidation: false,
    noSuggestionDiagnostics: false,
  });

  const snippetKind = monaco.languages.CompletionItemKind.Snippet;
  const functionKind = monaco.languages.CompletionItemKind.Function;
  const keywordKind = monaco.languages.CompletionItemKind.Keyword;

  // Keep the most requested JavaScript snippet at the top when typing "con".
  monaco.languages.registerCompletionItemProvider(
    ["javascript", "typescript", "javascriptreact", "typescriptreact"],
    {
      provideCompletionItems(model: any, position: any) {
        const word = model.getWordUntilPosition(position);
        const range = {
          startLineNumber: position.lineNumber,
          endLineNumber: position.lineNumber,
          startColumn: word.startColumn,
          endColumn: word.endColumn,
        };
        const snippets = [
          { label: "console.log()", filterText: "con console.log clg", insertText: "console.log($1);$0", detail: "Log a value to the console", sortText: "0000" },
          { label: "console.error()", filterText: "console.error", insertText: "console.error($1);$0", detail: "Log an error", sortText: "0001" },
          { label: "console.warn()", filterText: "console.warn", insertText: "console.warn($1);$0", detail: "Log a warning", sortText: "0002" },
          { label: "function", filterText: "fn function", insertText: "function ${1:name}(${2:params}) {\n\t${0}\n}", detail: "Function declaration" },
          { label: "arrow function", filterText: "af arrow", insertText: "const ${1:name} = (${2:params}) => {\n\t${0}\n};", detail: "Arrow function" },
          { label: "if statement", filterText: "if", insertText: "if (${1:condition}) {\n\t${0}\n}", detail: "If statement" },
          { label: "for loop", filterText: "for", insertText: "for (let ${1:i} = 0; ${1:i} < ${2:length}; ${1:i}++) {\n\t${0}\n}", detail: "For loop" },
          { label: "try / catch", filterText: "try catch", insertText: "try {\n\t${1}\n} catch (${2:error}) {\n\t${0}\n}", detail: "Try/catch block" },
          { label: "import", filterText: "imp import", insertText: "import ${2:name} from '${1:module}';$0", detail: "ES module import" },
        ];
        return {
          suggestions: snippets.map((item: any) => ({
            ...item,
            kind: snippetKind,
            insertTextRules: monaco.languages.CompletionItemInsertTextRule.InsertAsSnippet,
            range,
          })),
        };
      },
    },
  );

  // Monaco does not ship a Python language server. These completions provide
  // useful Python built-ins and snippets without pretending to offer Pyright.
  monaco.languages.registerCompletionItemProvider("python", {
    triggerCharacters: ["."],
    provideCompletionItems(model: any, position: any) {
      const word = model.getWordUntilPosition(position);
      const range = {
        startLineNumber: position.lineNumber,
        endLineNumber: position.lineNumber,
        startColumn: word.startColumn,
        endColumn: word.endColumn,
      };
      const items = [
        ["print()", "print(${1:value})$0", "Print a value", functionKind],
        ["len()", "len(${1:object})$0", "Return the length of an object", functionKind],
        ["range()", "range(${1:start}, ${2:stop})$0", "Generate a range of numbers", functionKind],
        ["input()", "input(${1:prompt})$0", "Read user input", functionKind],
        ["type()", "type(${1:object})$0", "Get an object's type", functionKind],
        ["def function", "def ${1:name}(${2:params}):\n\t${0:pass}", "Define a function", snippetKind],
        ["class", "class ${1:Name}:\n\tdef __init__(self):\n\t\t${0:pass}", "Define a class", snippetKind],
        ["if __name__", "if __name__ == '__main__':\n\t${0:pass}", "Main module guard", snippetKind],
        ["for loop", "for ${1:item} in ${2:items}:\n\t${0:pass}", "For loop", snippetKind],
        ["if statement", "if ${1:condition}:\n\t${0:pass}", "If statement", snippetKind],
        ["try / except", "try:\n\t${1:pass}\nexcept ${2:Exception} as ${3:error}:\n\t${0:pass}", "Try/except block", snippetKind],
        ["import", "import ${1:module}$0", "Import a module", keywordKind],
        ["from import", "from ${1:module} import ${2:name}$0", "Import from a module", keywordKind],
        ["True", "True", "Boolean true", keywordKind],
        ["False", "False", "Boolean false", keywordKind],
        ["None", "None", "Null value", keywordKind],
      ];
      return {
        suggestions: items.map(([label, insertText, detail, kind]: any) => ({
          label,
          insertText,
          detail,
          kind,
          range,
          insertTextRules: typeof insertText === "string" && insertText.includes("${")
            ? monaco.languages.CompletionItemInsertTextRule.InsertAsSnippet
            : undefined,
        })),
      };
    },
  });
}
