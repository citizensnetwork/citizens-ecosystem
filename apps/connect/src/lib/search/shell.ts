/** The app's own page, as the build wrote it (scripts/build-frontend.js → public/index.html). next.config.ts packs the file with the routes that read it. */
import { readFile } from "node:fs/promises";
import { join } from "node:path";

let kept: Promise<string> | null = null;
export function readShell(): Promise<string> {
  // kept for the life of the server in production; read afresh in development, where a build can replace it
  if (kept && process.env.NODE_ENV === "production") return kept;
  kept = readFile(join(process.cwd(), "public", "index.html"), "utf8");
  kept.catch(() => { kept = null; });
  return kept;
}
