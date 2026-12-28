import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

const data = await mkdtemp(join(tmpdir(), "bdlearn-check-"));
const host = "127.0.0.1";
const port = process.env.PORT ?? "3102";
const server = Bun.spawn([process.execPath, "launcher/launcher.ts"], {
  stdio: ["ignore", "inherit", "inherit"],
  env: { ...process.env, HOST: host, PORT: port, DATA_DIR: data, PUBLIC_URL: `http://${host}:${port}` },
});
for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, () => server.kill(signal));
}
try {
  process.exitCode = await server.exited;
} finally {
  await rm(data, { force: true, recursive: true });
}
