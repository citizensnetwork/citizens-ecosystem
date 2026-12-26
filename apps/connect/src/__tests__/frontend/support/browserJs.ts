import ts from "typescript";

const done = new Map<string, string>();

/**
 * The code a browser gets from one typed screen (`src/frontend/app/*.tsx`): the types and the `export`s are gone and the
 * rest is untouched, as in the build (@citizens/frontend-build). For a test that evaluates a screen against its own `window`.
 */
export function browserJs(source: string): string {
  const had = done.get(source);
  if (had !== undefined) return had;
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext, jsx: ts.JsxEmit.React, removeComments: false },
    fileName: "screen.tsx",
  });
  const js = outputText.replace(/^export \{[^}]*\};?$/gm, "").replace(/^export (?=const |let |function |async function |class )/gm, "");
  done.set(source, js);
  return js;
}
