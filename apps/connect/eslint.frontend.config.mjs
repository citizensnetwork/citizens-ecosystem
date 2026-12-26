import { createRequire } from "node:module";

// The browser screens (src/frontend/app/**). TypeScript already refuses an undefined name or a wrong property
// (tsconfig.frontend.json); this adds the mistakes it cannot see, above all a hook that runs on some renders only,
// which takes the whole screen down. The API's own rules are in eslint.config.mjs.
const require = createRequire(import.meta.url);
const fromNext = createRequire(require.resolve("eslint-config-next"));

const config = [
  {
    files: ["src/frontend/app/**/*.tsx"],
    linterOptions: { reportUnusedDisableDirectives: "off" },
    languageOptions: { parser: fromNext("@typescript-eslint/parser") },
    // exhaustive-deps is loaded so the files' own disable comments for it resolve; it is not switched on
    plugins: { "react-hooks": fromNext("eslint-plugin-react-hooks") },
    rules: {
      "react-hooks/rules-of-hooks": "error",
      "no-constant-binary-expression": "error",
      "no-dupe-else-if": "error",
      "no-dupe-keys": "error",
      "no-self-compare": "error",
      "no-unreachable": "error",
      "no-unsafe-optional-chaining": "error",
    },
  },
];

export default config;
