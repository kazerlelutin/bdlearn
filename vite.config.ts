import { solidStart } from "@solidjs/start/config";
import { nitro } from "nitro/vite";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [solidStart(), nitro({ preset: "bun", compressPublicAssets: true, serverEntry: { handler: "./src/server-entry.ts" } })],
});
