/**
 * The frontend's type debt may only go down.
 *
 * `tsconfig.frontend.json` stops an undefined name, a wrong property and a missing setting. Two stricter levels are not
 * reached yet: values whose type nobody wrote down, and values that may be empty. This counts what each would complain
 * about, plus the `any`s written by hand, and fails when a count is higher than config/frontend-type-debt.json says.
 *
 *   node scripts/frontend-type-debt.mjs            check (part of `pnpm typecheck`)
 *   node scripts/frontend-type-debt.mjs --write    write the new, lower counts down
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import ts from 'typescript';

const root = resolve(import.meta.dirname, '..');
const file = join(root, 'config', 'frontend-type-debt.json');
const config = ts.getParsedCommandLineOfConfigFile(join(root, 'tsconfig.frontend.json'), {}, { ...ts.sys, onUnRecoverableConfigFileDiagnostic: (d) => { throw new Error(String(d.messageText)); } });
const isScreen = (name) => name.includes('/src/frontend/app/');

function complaints(extra) {
  const program = ts.createProgram(config.fileNames, { ...config.options, ...extra });
  return program.getSourceFiles().filter((f) => isScreen(f.fileName)).reduce((n, f) => n + program.getSemanticDiagnostics(f).length, 0);
}
function writtenAny() {
  let n = 0;
  for (const name of config.fileNames.filter(isScreen)) {
    const visit = (node) => { if (node.kind === ts.SyntaxKind.AnyKeyword) n += 1; ts.forEachChild(node, visit); };
    visit(ts.createSourceFile(name, readFileSync(name, 'utf8'), ts.ScriptTarget.Latest, false, ts.ScriptKind.TSX));
  }
  return n;
}

const now = { untypedValues: complaints({ noImplicitAny: true }), possiblyEmpty: complaints({ strictNullChecks: true }), writtenAny: writtenAny() };
if (process.argv.includes('--write')) {
  writeFileSync(file, `${JSON.stringify(now, null, 2)}\n`);
  console.log('[type-debt] written', now);
} else {
  const allowed = JSON.parse(readFileSync(file, 'utf8'));
  const total = (o) => o.untypedValues + o.writtenAny;   // typing a value as `any` is not progress, and naming one is not a step back
  const worse = [];
  if (total(now) > total(allowed)) worse.push(`values without a real type: ${total(now)}, at most ${total(allowed)}`);
  if (now.possiblyEmpty > allowed.possiblyEmpty) worse.push(`values that may be empty: ${now.possiblyEmpty}, at most ${allowed.possiblyEmpty}`);
  if (worse.length) {
    console.error(`[type-debt] The frontend has more type debt than before.\n  ${worse.join('\n  ')}\nGive the new code real types (see docs/FRONTEND_RULES.md).`);
    process.exit(1);
  }
  const better = total(now) < total(allowed) || now.possiblyEmpty < allowed.possiblyEmpty;
  console.log(`[type-debt] ok${better ? ' and lower than before: run node scripts/frontend-type-debt.mjs --write to keep it' : ''}`, now);
}
