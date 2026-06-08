using System;
using System.IO;
using UnityEngine;
using UnityEditor;
using Puerts;

// Headless TS-in-Unity runner for agents.
//
// Invoked via:
//   Unity.exe -batchmode -nographics -quit -projectPath <project> \
//             -logFile run.log -executeMethod KitRunner.RunTS
//
// It loads <project>/Assets/StreamingAssets/main.mjs (compiled from unity-kit/src/main.ts)
// through a puerts JsEnv and exits the editor with a process code that reflects the result:
//   0 -> pass        1 -> fail (uncaught JS error, or JS called CS.KitRunner.SetResult(1))
//
// console.log inside the TS routes to UnityEngine.Debug.Log, which lands in the -logFile,
// so run.mjs can echo the output and key off the exit code.
public static class KitRunner
{
    private static int _exitCode = 0;
    private static bool _done = false;

    // Callable from JS:  CS.KitRunner.SetResult(0)  // pass
    //                    CS.KitRunner.SetResult(1)  // fail
    // Optional — a TS that just runs to completion without throwing is treated as a pass.
    [UnityEngine.Scripting.Preserve]
    public static void SetResult(int code)
    {
        _exitCode = code;
        _done = true;
    }

    public static void RunTS()
    {
        BackendType backend = ResolveBackend();
        Debug.Log("[unity-kit] backend=" + backend);

        string entry = Environment.GetEnvironmentVariable("PUERTS_ENTRY");
        if (string.IsNullOrEmpty(entry)) entry = "main.mjs";

        JsEnv env = null;
        try
        {
            env = new JsEnv(new StreamingAssetsLoader(), -1, backend, IntPtr.Zero, IntPtr.Zero);
            Debug.Log("[unity-kit] running " + entry);
            env.ExecuteModule(entry);

            // Drain async work (promises, setTimeout) until JS reports a result or we time out.
            const int maxTicks = 10000; // ~10s wall ceiling
            int ticks = 0;
            while (!_done && ticks < maxTicks)
            {
                env.Tick();
                System.Threading.Thread.Sleep(1);
                ticks++;
            }

            if (!_done)
                Debug.Log("[unity-kit] entry completed with no explicit SetResult; treating as pass");
        }
        catch (Exception e)
        {
            // GetBaseException unwraps the puerts/reflection wrapper so the JS error is visible.
            Debug.LogError("[unity-kit] KIT_FAIL " + e.GetBaseException());
            _exitCode = 1;
        }
        finally
        {
            if (env != null)
            {
                try { env.Dispose(); } catch { /* ignore teardown noise */ }
            }
        }

        Debug.Log("[unity-kit] " + (_exitCode == 0 ? "KIT_PASS" : "KIT_FAIL") + " exit=" + _exitCode);
        EditorApplication.Exit(_exitCode);
    }

    private static BackendType ResolveBackend()
    {
        string name = Environment.GetEnvironmentVariable("PUERTS_BACKEND");
        switch ((name ?? "v8").Trim().ToLower())
        {
            case "":
            case "v8":
                return BackendType.V8;
            case "qjs":
            case "quickjs":
                return BackendType.QuickJS;
            case "node":
            case "nodejs":
                return BackendType.Node;
            default:
                Debug.LogWarning("[unity-kit] unknown PUERTS_BACKEND '" + name + "', defaulting to v8");
                return BackendType.V8;
        }
    }
}

// Loads ES modules for the kit. Your TS lands in Assets/StreamingAssets (as .mjs),
// but puerts' own builtins (puerts/esm_bootstrap.cjs, csharp.mjs, log.mjs, ...) live
// in the core upm package's Resources/. So this loader checks StreamingAssets first,
// then falls back to Resources. Modeled on Puerts.UnitTest.UnitTestLoader2
// (unity/test/Src/UnitTestLoader.cs).
public class StreamingAssetsLoader : IResolvableLoader, ILoader, IModuleChecker
{
    // Unity Resources are keyed without extension; .cjs/.mjs are imported as .txt-like
    // TextAssets, so strip the extension when probing Resources.
    private static string FixSpecifier(string specifier)
    {
        return (specifier.EndsWith(".cjs") || specifier.EndsWith(".mjs"))
            ? specifier.Substring(0, specifier.Length - 4)
            : specifier;
    }

    [UnityEngine.Scripting.Preserve]
    public bool IsESM(string filepath)
    {
        return !filepath.EndsWith(".cjs");
    }

    [UnityEngine.Scripting.Preserve]
    public string Resolve(string specifier, string referrer)
    {
        if (PathHelper.IsRelative(specifier))
        {
            specifier = PathHelper.normalize(PathHelper.Dirname(referrer) + "/" + specifier);
        }

        // Absolute path already resolved (re-entrant resolve).
        if (specifier.StartsWith(UnityEngine.Application.streamingAssetsPath))
        {
            return File.Exists(specifier) ? specifier : null;
        }

        // 1. StreamingAssets (the agent's compiled TS).
        string path = UnityEngine.Application.streamingAssetsPath + "/" + specifier;
        if (File.Exists(path)) return path;
        if (File.Exists(path + ".mjs")) return specifier + ".mjs";

        // 2. Resources (puerts builtins + anything bundled in a upm package).
        if (UnityEngine.Resources.Load(FixSpecifier(specifier)) != null) return specifier;
        if (UnityEngine.Resources.Load(FixSpecifier(specifier + ".mjs")) != null) return specifier + ".mjs";
        if (UnityEngine.Resources.Load(FixSpecifier(specifier + "/index.js")) != null) return specifier + "/index.js";

        return null;
    }

    [UnityEngine.Scripting.Preserve]
    public bool FileExists(string specifier)
    {
        return !string.IsNullOrEmpty(Resolve(specifier, "."));
    }

    [UnityEngine.Scripting.Preserve]
    public string ReadFile(string specifier, out string debugpath)
    {
        debugpath = specifier;
        if (string.IsNullOrEmpty(specifier)) return null;

        // StreamingAssets file (absolute or relative).
        if (specifier.StartsWith(UnityEngine.Application.streamingAssetsPath))
        {
            return File.Exists(specifier) ? File.ReadAllText(specifier) : null;
        }
        string saPath = UnityEngine.Application.streamingAssetsPath + "/" + specifier;
        if (File.Exists(saPath))
        {
            debugpath = saPath;
            return File.ReadAllText(saPath);
        }

        // Resources fallback (puerts builtins).
        var asset = UnityEngine.Resources.Load<UnityEngine.TextAsset>(FixSpecifier(specifier));
        if (asset != null) return asset.text;

        return null;
    }
}
