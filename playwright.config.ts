import { defineConfig, devices } from "@playwright/test";
import { defineBddConfig } from "playwright-bdd";
import { randomUUID } from "node:crypto";

const testDir = defineBddConfig({
  features: "tests/e2e/features/*.feature",
  steps: "tests/e2e/steps.ts",
});

process.env.BDLEARN_TEST_PASSWORD ??= randomUUID();

export default defineConfig({
  testDir,
  workers: 1,
  use: { ...devices["Desktop Chrome"], baseURL: "http://127.0.0.1:3101" },
  webServer: {
    command: "bun scripts/test-server.ts",
    url: "http://127.0.0.1:3101/healthz",
    timeout: 30_000,
    gracefulShutdown: { signal: "SIGTERM", timeout: 5000 },
    env: { PORT: "3101", HOST: "127.0.0.1", ADMIN_EMAIL: "admin@example.test", ADMIN_PASSWORD: process.env.BDLEARN_TEST_PASSWORD },
  },
});
