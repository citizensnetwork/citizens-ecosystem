import { createRequire } from "node:module";
import { next15FlatConfig } from "../../packages/config/eslint-next15.mjs";

const require = createRequire(import.meta.url);

const eslintConfig = [
  ...next15FlatConfig({
    eslintConfigNextPkg: require.resolve("eslint-config-next"),
    // Installed React is 19.3. "detect" would resolve the same line, but it
    // calls context.getFilename(), which ESLint 10 removed.
    reactVersion: "19.3",
    typescript: true,
  }),
  {
    // src/frontend/** is the browser app: typed by tsconfig.frontend.json and linted by
    // eslint.frontend.config.mjs, not by the API's rules. public/ and mobile-dist/ are
    // scripts/build-frontend.js's generated copies/bundles of it (gitignored build output).
    // .claude/** is gitignored session scratch, never product code.
    ignores: [".next/**", "out/**", "build/**", "android/**", "ios/**", "src/frontend/**", "public/**", "mobile-dist/**", "coverage/**", ".claude/**", "next-env.d.ts"],
  },
];

export default eslintConfig;
