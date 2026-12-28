import { afterEach, expect, test } from "bun:test";
import { cp, mkdir, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { writeJson } from "./files";
import { readUpdateState, writeUpdateState } from "./state";

let temporary: string | undefined;
let launcher: ReturnType<typeof Bun.spawn<"ignore", "ignore", "ignore">> | undefined;
afterEach(async () => {
  launcher?.kill();
  await launcher?.exited;
  launcher = undefined;
  if (temporary) await rm(temporary, { recursive: true, force: true });
});

async function ready(get: () => Promise<boolean>) {
  for (let count = 0; count < 60; count++) {
    if (await get().catch(() => false)) return;
    await Bun.sleep(75);
  }
  throw new Error("Le lanceur n’a pas atteint l’état attendu.");
}

async function setup() {
  temporary = await mkdtemp(join(tmpdir(), "bdlearn-launcher-test-"));
  const app = join(temporary, "app");
  const data = join(temporary, "data");
  const reserve = Bun.serve({ hostname: "127.0.0.1", port: 0, fetch: () => new Response() });
  const port = reserve.port;
  await reserve.stop(true);
  await cp(import.meta.dir, join(app, "launcher"), { recursive: true });
  await mkdir(join(app, "course"), { recursive: true });
  await mkdir(join(app, ".output/server"), { recursive: true });
  await Bun.write(join(app, ".output/VERSION"), "1.0.0\n");
  await Bun.write(join(app, ".output/server/index.mjs"), server("1.0.0"));
  await writeJson(join(data, "catalog.json"), { current: "catalogue-actif" });
  return { app, data, port };
}

function server(version: string) {
  return `Bun.serve({port:Number(process.env.PORT),hostname:"127.0.0.1",fetch:()=>Response.json({version:${JSON.stringify(version)}})});`;
}

for (const healthy of [true, false]) {
  test(healthy ? "le lanceur valide une version saine" : "le lanceur rétablit le catalogue et la version après un échec", async () => {
    const { app, data, port } = await setup();
    const candidate = join(data, "releases/1.1.0/.output/server/index.mjs");
    await Bun.write(candidate, healthy ? server("1.1.0") : `
      await Bun.write(process.env.DATA_DIR + "/catalog.json", '{"current":"revision-candidate"}');
      process.exit(1);
    `);
    await writeUpdateState(data, {
      active: { version: "1.0.0", source: "bundled" },
      pending: {
        candidate: { version: "1.1.0", source: "release" },
        catalog: { current: "catalogue-actif" },
      },
    });
    launcher = Bun.spawn([process.execPath, join(app, "launcher/launcher.ts")], {
      env: { ...process.env, DATA_DIR: data, PORT: String(port), BDLEARN_HEALTH_TIMEOUT: "1500" },
      stdin: "ignore", stdout: "ignore", stderr: "ignore",
    });
    const wanted = healthy ? "1.1.0" : "1.0.0";
    await ready(async () => {
      const current = await readUpdateState(data);
      const response = await fetch(`http://127.0.0.1:${port}/healthz`, { signal: AbortSignal.timeout(200) });
      return !current.pending && current.active?.version === wanted && (await response.json()).version === wanted;
    });
    expect((await readUpdateState(data)).failure?.version).toBe(healthy ? undefined : "1.1.0");
    expect(await Bun.file(join(data, "catalog.json")).json()).toEqual({ current: "catalogue-actif" });
  }, 8000);
}
