// unity-kit runner: compile src TS, run it headless in the Unity editor through
// puerts, then surface the log and the editor's exit code.
//
// Usage:
//   node run.mjs --unity "C:\Program Files\Unity\Hub\Editor\6000.3.11f1\Editor\Unity.exe"
//   node run.mjs --unity <path> --backend qjs        # v8 (default) | qjs | node
//   node run.mjs --unity <path> --entry main.mjs     # which compiled module to execute
//
// Exit code mirrors the Unity editor: 0 = pass, non-zero = fail.
// Node is not on PATH on this machine; invoke with C:\nvm4w\nodejs\node.exe.

import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync, renameSync, rmSync, mkdirSync } from 'node:fs';
import { join, dirname, extname, basename } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));

function arg(name, fallback) {
    const i = process.argv.indexOf('--' + name);
    return i !== -1 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
}

const unityPath = arg('unity', process.env.UNITY_EDITOR_PATH);
const backend = arg('backend', 'v8');
const entry = arg('entry', 'main.mjs');

if (!unityPath) {
    console.error('error: --unity <path-to-Unity.exe> is required (or set UNITY_EDITOR_PATH)');
    process.exit(2);
}
if (!existsSync(unityPath)) {
    console.error(`error: Unity editor not found at: ${unityPath}`);
    process.exit(2);
}

const projectPath = join(__dirname, 'project');
const streamingAssets = join(projectPath, 'Assets', 'StreamingAssets');
const logFile = join(__dirname, 'run.log');

// --- 1. Compile TS -> StreamingAssets, then normalize .js -> .mjs (puerts wants .mjs) ---
console.log('[run] compiling TypeScript...');
const tsc = spawnSync(process.execPath, [join(__dirname, 'node_modules', 'typescript', 'bin', 'tsc'), '-p', join(__dirname, 'tsconfig.json')], {
    stdio: 'inherit',
});
if (tsc.status !== 0) {
    console.error('[run] tsc failed');
    process.exit(tsc.status ?? 1);
}

mkdirSync(streamingAssets, { recursive: true });
for (const f of readdirSync(streamingAssets)) {
    if (extname(f) === '.js') {
        const from = join(streamingAssets, f);
        const to = join(streamingAssets, basename(f, '.js') + '.mjs');
        rmSync(to, { force: true });
        renameSync(from, to);
    }
}
console.log('[run] compiled modules:', readdirSync(streamingAssets).filter(f => f.endsWith('.mjs')).join(', ') || '(none)');

// --- 2. Run Unity in batchmode, executing KitRunner.RunTS ---
rmSync(logFile, { force: true });
console.log(`[run] launching Unity (backend=${backend}, entry=${entry})...`);
const unity = spawnSync(unityPath, [
    '-batchmode', '-nographics', '-quit',
    '-projectPath', projectPath,
    '-logFile', logFile,
    '-executeMethod', 'KitRunner.RunTS',
], {
    stdio: 'inherit',
    env: { ...process.env, PUERTS_BACKEND: backend, PUERTS_ENTRY: entry },
});

// --- 3. Surface the log (the puerts console output + KIT_PASS/KIT_FAIL marker) ---
if (existsSync(logFile)) {
    const log = readFileSync(logFile, 'utf-8');
    const interesting = log.split(/\r?\n/).filter(l =>
        /\[unity-kit\]|\[main\.ts\]|main\.ts|KIT_PASS|KIT_FAIL|Exception|error CS|\[Log\]|\[LogError\]/.test(l)
    );
    console.log('\n----- run.log (filtered) -----');
    console.log(interesting.join('\n') || '(no matching lines; see ' + logFile + ')');
    console.log('------------------------------\n');
}

const code = unity.status ?? 1;
console.log(`[run] Unity exited with code ${code} -> ${code === 0 ? 'PASS' : 'FAIL'}`);
process.exit(code);
