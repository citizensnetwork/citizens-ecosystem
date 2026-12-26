import { stripTypeScriptTypes } from 'node:module';

const done = new Map<string, string>();

/**
 * The code a browser gets from one typed screen (`src/frontend/app/*.tsx`): the types and the `export`s are gone and the
 * rest is untouched, as in the build (@citizens/frontend-build). For a test that evaluates a screen against its own `window`.
 */
export function browserJs(source: string): string {
  const had = done.get(source);
  if (had !== undefined) return had;
  // Node's own stripper leaves every other character where it was, and is ten times faster than the compiler: with coverage
  // on, compiling the portal's screens took a test file past its ten seconds.
  const js = stripTypeScriptTypes(source)
    .replace(/^export \{[^}]*\};?$/gm, '')
    .replace(/^export (?=const |let |function |async function |class )/gm, '');
  done.set(source, js);
  return js;
}
