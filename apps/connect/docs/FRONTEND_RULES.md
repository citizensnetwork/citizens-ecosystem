# Frontend rules

The browser app is `src/frontend/app/*.tsx`. CI enforces everything on this page, so a change that breaks a rule does not merge.

| Rule | What enforces it |
| --- | --- |
| Every screen is a typed `.tsx` file | `frontendRules.test.ts` |
| No undefined name, wrong property, missing setting or unused code | `pnpm typecheck` (`tsconfig.frontend.json`) |
| Type debt never goes up | `scripts/frontend-type-debt.mjs`, part of `pnpm typecheck` |
| A React hook never runs after an early return | `pnpm lint` (`eslint.frontend.config.mjs`) |
| Every global is declared with its real type | `frontendRules.test.ts` against `src/frontend/globals.d.ts` |
| A colour is written down once, as a token in `assets/map-v2.css` | `frontendRules.test.ts` |
| Text sizes in the shared stylesheets come from tokens | `frontendRules.test.ts` |

## Adding a screen

1. Create `src/frontend/app/<name>.tsx`. Write it as a module, with no wrapper function around it.
2. End it with what other files need: `window.MyScreen = MyScreen;` and `export { MyScreen };`.
3. Add its line to `src/frontend/globals.d.ts`.
4. Add the file to `appFileOrder` (or `laterFiles`) in `scripts/build-frontend.js`, and to `src/frontend/index.html`, in the same place.

A screen reads another through `window`, for example `window.UI.Button`. Do not `import` another screen: each file is compiled on its own. `import type` is fine.

## Types

- Say what a prop is. `Fn` and `any` are for old code whose type nobody has written down yet; do not add new ones.
- Do not use `@ts-ignore` or `@ts-nocheck`. A test refuses them.
- When the type debt goes down, run `node scripts/frontend-type-debt.mjs --write` and commit the file.

## Colours and sizes

- Use a token that changes with light and dark where one fits: `--text-1`, `--surface-1`, `--accent`.
- `--cn-*` is the shell's palette. It is the same in both looks, so a rule picks the one it needs.
- A see-through colour is `color-mix(in srgb, var(--cn-ink) 60%, transparent)`.
- A new colour gets a name in `:root` in `assets/map-v2.css` first.
