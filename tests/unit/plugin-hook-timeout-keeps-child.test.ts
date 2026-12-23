// A blocking hook timeout must fail open without killing the plugin child: a parent
// event-loop stall is not a hung plugin, and the loader has no respawn of its own.
import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { loadPlugin, type LoadedPlugin } from "../../src/lib/plugins/loader.ts";

test(
  "onRequest timeout keeps the plugin child alive for the next call",
  { timeout: 15_000 },
  async (t) => {
    const pluginDir = await mkdtemp(join(tmpdir(), "omniroute-plugin-timeout-"));
    const entryPoint = join(pluginDir, "index.mjs");
    let loaded: LoadedPlugin | undefined;
    t.after(async () => {
      loaded?.cleanup();
      await rm(pluginDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
    });

    await writeFile(
      entryPoint,
      `let first = true;
export async function onRequest() {
  if (first) {
    first = false;
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  return { ok: true };
}
`,
      "utf-8"
    );

    loaded = await loadPlugin(
      entryPoint,
      {
        name: "timeout-keeps-child",
        version: "1.0.0",
        license: "MIT",
        main: "index.mjs",
        source: "local",
        tags: [],
        requires: { permissions: [] },
        hooks: { onRequest: true, onResponse: false, onError: false },
      },
      { hookTimeoutMs: 50 }
    );

    // onRequest is fail-open: a timeout is logged and the caller gets undefined.
    const first = await loaded!.plugin.onRequest!({});
    assert.equal(first, undefined);
    await new Promise((resolve) => setTimeout(resolve, 250));
    const second = await loaded!.plugin.onRequest!({});
    assert.deepEqual(second, { ok: true });
  }
);
