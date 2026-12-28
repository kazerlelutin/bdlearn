import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

const data = await mkdtemp(join(tmpdir(), "bdlearn-check-"));
const server = Bun.spawn([process.execPath, "launcher/launcher.ts"], {
  stdio: ["ignore", "inherit", "inherit"],
  env: { ...process.env, HOST: "127.0.0.1", PORT: process.env.PORT ?? "3102", DATA_DIR: data },
});
for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, () => server.kill(signal));
}
try {
  process.exitCode = await server.exited;
} finally {
  await rm(data, { force: true, recursive: true });
}
