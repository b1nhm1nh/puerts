// Minimal ambient typing for the puerts playground so plain `tsc` compiles the
// kit without the full generated d.ts. Everything C#-side is `any` — this is a
// playground, not a typed binding. For real intellisense, run puerts' d.ts
// generation and point tsconfig at unity/upms/core/Typing/puerts/index.d.ts.

// puerts builtin module form (also valid at runtime): `import { UnityEngine } from 'csharp'`.
declare module 'csharp' {
    const anyExport: any;
    export = anyExport;
}
declare module 'puerts' {
    const anyExport: any;
    export = anyExport;
}

// puerts globals — available without import inside the JS runtime.
declare const CS: any;     // the whole C# side: CS.UnityEngine.*, CS.YourType.*
declare const puer: any;
declare const puerts: any;
declare function require(name: string): any;

// JS runtime essentials provided by the engine (V8 / QuickJS / Node), declared
// here so we don't have to pull in the DOM lib just for these.
declare const console: {
    log(...args: any[]): void;
    info(...args: any[]): void;
    warn(...args: any[]): void;
    error(...args: any[]): void;
};
declare function setTimeout(handler: (...args: any[]) => void, timeout?: number, ...args: any[]): number;
declare function clearTimeout(handle: number): void;
declare function setInterval(handler: (...args: any[]) => void, timeout?: number, ...args: any[]): number;
declare function clearInterval(handle: number): void;
