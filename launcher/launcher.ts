import { spawn, type ChildProcess } from "node:child_process";
import { cp, mkdir, mkdtemp, readFile, rename, rm, stat } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { dataDirectory, readJson, writeJson } from "./files";
import { compareVersions, type InstalledRelease, readUpdateState, releasePattern, restartCode, writeUpdateState } from "./state";

const appRoot = resolve(import.meta.dir, "..");
const data = dataDirectory();
const releases = join(data, "releases");
const launcherPort = Number(process.env.PORT ?? 3000);
const deadline = Number(process.env.BDLEARN_HEALTH_TIMEOUT ?? 90_000);
const pointer = join(data, "catalog.json");
let child: ChildProcess | undefined;
let stopping = false;

for (const signal of ["SIGTERM", "SIGINT"] as const) {
  process.on(signal, () => {
    stopping = true;
    child?.kill(signal);
  });
}

async function usable(path: string) {
  return stat(path).then((value) => value.isFile(), () => false);
}

function releaseRoot(release: InstalledRelease) {
  if (!releasePattern.test(release.version)) throw new Error("Version de lancement invalide.");
  return join(releases, release.version);
}

async function installBundled() {
  const version = (await readFile(join(appRoot, ".output", "VERSION"), "utf8")).trim();
  const release: InstalledRelease = { version, source: "bundled" };
  const path = releaseRoot(release);
  if (await usable(join(path, ".output", "server", "index.mjs"))) return release;
  await mkdir(dirname(path), { recursive: true });
  const staging = await mkdtemp(join(releases, ".bundle-"));
  try {
    await cp(join(appRoot, ".output"), join(staging, ".output"), { recursive: true, verbatimSymlinks: true });
    await cp(join(appRoot, "course"), join(staging, "course"), { recursive: true });
    await rename(staging, path);
  } finally {
    await rm(staging, { recursive: true, force: true });
  }
  return release;
}

async function run(release: InstalledRelease) {
  const path = releaseRoot(release);
  const process = child = spawn(globalThis.process.execPath, [join(path, ".output", "server", "index.mjs")], {
    cwd: path,
    stdio: "inherit",
    env: { ...globalThis.process.env, DATA_DIR: data, COURSE_SEED_DIR: join(path, "course"), BDLEARN_LAUNCHER: "1" },
  });
  let done = false;
  const exited = new Promise<number>((resolveExit) => {
    process.once("error", () => { done = true; resolveExit(1); });
    process.once("exit", (code, signal) => { done = true; resolveExit(code ?? (signal ? 1 : 0)); });
  });
  const end = Date.now() + deadline;
  while (!stopping && !done && Date.now() < end) {
    try {
      const response = await fetch(`http://127.0.0.1:${launcherPort}/healthz`, { signal: AbortSignal.timeout(500) });
      const health = await response.json() as { version?: string };
      if (response.ok && health.version === release.version) return { healthy: true, exited };
    } catch {
      // The child can still be starting.
    }
    await Promise.race([exited, Bun.sleep(200)]);
  }
  if (!done) {
    process.kill("SIGTERM");
    await Promise.race([exited, Bun.sleep(2500)]);
    if (!done) process.kill("SIGKILL");
  }
  await exited;
  return { healthy: false, exited };
}

const bundled = await installBundled();

while (!stopping) {
  const state = await readUpdateState(data);
  if (!state.pending && (!state.active || compareVersions(bundled.version, state.active.version) > 0) && state.failure?.version !== bundled.version) {
    state.pending = { candidate: bundled, catalog: await readJson(pointer) };
    await writeUpdateState(data, state);
  }
  const previous = state.active;
  const target = state.pending?.candidate ?? previous ?? bundled;
  console.info(`BDlearn ${target.version}${state.pending ? " (essai)" : ""}`);
  const result = await run(target);
  if (stopping) break;
  if (!result.healthy) {
    if (!state.pending) {
      process.exitCode = 1;
      break;
    }
    if (state.pending.catalog) await writeJson(pointer, state.pending.catalog);
    else await rm(pointer, { force: true });
    const message = "La version n’a pas passé le contrôle de santé. La révision précédente du catalogue a été rétablie.";
    await writeUpdateState(data, { active: previous, failure: { version: target.version, message, date: Date.now() } });
    console.error(`BDlearn ${target.version}: ${message}`);
    if (previous) continue;
    process.exitCode = 1;
    break;
  }
  if (state.pending) await writeUpdateState(data, { active: target });
  const code = await result.exited;
  if (stopping) break;
  if (code !== restartCode) {
    process.exitCode = code;
    break;
  }
}
