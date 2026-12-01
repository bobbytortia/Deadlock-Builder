// Minimal ambient declarations so tests type-check without @types/node.
declare module 'node:fs' {
  export function existsSync(path: URL | string): boolean;
  export function readFileSync(path: URL | string, encoding: 'utf8'): string;
}
declare const performance: { now(): number };
declare const console: { log(...args: unknown[]): void };
declare class URL { constructor(url: string, base?: string); }
interface ImportMeta { url: string }
declare const process: { env: Record<string, string | undefined> };
