/** Types for scripts/copyright.js (plain CommonJS, shared by the build, the server and the browser). */
export interface CopyrightWords {
  timeZone: string;
  owner: string;
  copyright: { line: string };
}
export declare function copyrightLine(words: CopyrightWords, now?: Date): string;
export declare function withCopyright(html: string, words: CopyrightWords, now?: Date): string;
