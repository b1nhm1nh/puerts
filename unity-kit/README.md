# unity-kit

A standalone playground for running **TypeScript inside Unity via puerts**, isolated
from the heavy multi-backend / IL2CPP test suite under `unity/test`. Write a `.ts`
file, run one command, read pass/fail from the exit code and log.

It runs JS **in the Unity editor in batchmode** (mono + reflection binding) — no
IL2CPP player build, no wrapper codegen — so the iterate loop is fast. `console.log`
in TS lands in the Unity log, which the runner echoes back.

## Prerequisites

- **Unity 6000.3.11f1** installed (e.g. `C:\Program Files\Unity\Hub\Editor\6000.3.11f1\Editor\Unity.exe`).
- **Node** — on this machine it is not on PATH; use `C:\nvm4w\nodejs\node.exe`.
- **puerts native plugins already built** into `unity/upms/*/Plugins/`. The kit
  references those upm packages by relative path (see `project/Packages/manifest.json`).
  If they are missing, build them once from `unity/`:
  ```
  cd unity/native/puerts     && node ../../cli make --config Debug
  cd ../papi-v8              && node ../../cli make --config Debug
  cd ../papi-quickjs         && node ../../cli make --config Debug
  cd ../papi-nodejs          && node ../../cli make --config Debug
  ```

## Setup (once)

```
cd unity-kit
C:\nvm4w\nodejs\npm.cmd install      # installs typescript
```

## Run

```
cd unity-kit
C:\nvm4w\nodejs\node.exe run.mjs --unity "C:\Program Files\Unity\Hub\Editor\6000.3.11f1\Editor\Unity.exe"
```

The first launch is slow (Unity imports the project). On success you'll see the
sample's `[main.ts]` log lines, `KIT_PASS`, and exit code `0`.

### Options

| Flag | Values | Default | Meaning |
|------|--------|---------|---------|
| `--unity <path>` | path to `Unity.exe` | `$UNITY_EDITOR_PATH` | required |
| `--backend <b>` | `v8` \| `qjs` \| `node` | `v8` | which JS engine to run on |
| `--entry <m>` | a compiled module name | `main.mjs` | which module to execute |

```
node run.mjs --unity <path> --backend qjs
```

## Write your own test

Edit `src/main.ts` (or add more `.ts` files and import them). The contract:

- `console.log(...)` / `console.error(...)` → Unity log (echoed by the runner).
- **Throwing** an error → the run **fails** (non-zero exit, `KIT_FAIL` in the log).
- Running to completion without throwing → **pass**.
- For async work, call `KitRunner.SetResult(0)` (pass) or `KitRunner.SetResult(1)`
  (fail) to end the run deterministically. The C# runner ticks the JS event loop
  (promises, `setTimeout`) for up to ~10s.

Reach into the engine through the puerts builtin `csharp` module:

```ts
import { UnityEngine, KitRunner } from 'csharp';
const v = UnityEngine.Vector3.one;
```

`csharp` is typed loosely as `any` here (`typing/csharp.d.ts`) so plain `tsc`
works without generated bindings. For full typed intellisense in a real project,
run puerts' d.ts generation and use `unity/upms/core/Typing/puerts/index.d.ts`.

## How it works

1. `tsc` compiles `src/*.ts` → `project/Assets/StreamingAssets/*.js`, which
   `run.mjs` renames to `*.mjs` (puerts' DefaultLoader treats `.mjs` as ESM).
2. `run.mjs` launches Unity batchmode with `-executeMethod KitRunner.RunTS`.
3. `KitRunner.cs` (editor script) creates a `JsEnv` on the chosen backend with a
   `StreamingAssetsLoader`, `ExecuteModule`s the entry, ticks the loop, then
   `EditorApplication.Exit(code)`.
4. `run.mjs` prints the filtered log and exits with Unity's code.

## Layout

```
unity-kit/
  README.md
  package.json          # tsc + run scripts
  tsconfig.json         # src/*.ts -> project/Assets/StreamingAssets
  run.mjs               # orchestrator (compile -> Unity -> exit code)
  src/main.ts           # the entrypoint you edit
  typing/csharp.d.ts    # loose ambient types for the puerts `csharp` module
  project/              # minimal Unity project (puerts upm via file: refs)
    Packages/manifest.json
    ProjectSettings/ProjectVersion.txt
    Assets/Editor/KitRunner.cs
    Assets/StreamingAssets/        # compiled .mjs land here (gitignored)
```
