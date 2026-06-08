// Sample puerts-in-Unity entrypoint. Agents edit this file.
//
// Contract:
//  - console.log / console.error route to the Unity log (run.mjs echoes them).
//  - Throwing an error => the run FAILS (non-zero exit, KIT_FAIL in the log).
//  - Running to completion without throwing => PASS.
//  - For async work, call CS.KitRunner.SetResult(0) (pass) or SetResult(1) (fail)
//    to end the run deterministically. The C# runner ticks the JS event loop
//    (promises, setTimeout) for up to ~10s.
//
// `CS` is the puerts global exposing the whole C# side (CS.UnityEngine.*, your
// own types, etc.). You can also `import { UnityEngine } from 'csharp'`. The kit
// types CS loosely as `any` (see typing/csharp.d.ts); for full typed intellisense
// in a real project, use puerts d.ts generation + unity/upms/core/Typing.

function assert(cond: boolean, msg: string): void {
    if (!cond) throw new Error('assertion failed: ' + msg);
}

console.log('[main.ts] hello from TypeScript running in Unity via puerts');

// 1. Pure JS sanity.
assert(1 + 1 === 2, 'math works');

// 2. Reach into the engine: prove the CS bridge is live.
const v = CS.UnityEngine.Vector3.one;
console.log('[main.ts] UnityEngine.Vector3.one =', `(${v.x}, ${v.y}, ${v.z})`);
assert(v.x === 1 && v.y === 1 && v.z === 1, 'Vector3.one is (1,1,1)');

// 3. Async still ticks (the C# runner drains the loop).
setTimeout(() => {
    console.log('[main.ts] setTimeout fired — async loop is alive');
    CS.KitRunner.SetResult(0); // pass
}, 50);
