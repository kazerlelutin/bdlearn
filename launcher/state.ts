import { join } from "node:path";
import { readJson, writeJson } from "./files";

export const releasePattern = /^\d{1,8}\.\d{1,8}\.\d{1,8}$/;
export const restartCode = 75;

export type InstalledRelease = { version: string; source: "bundled" | "release" };
export type UpdateState = {
  active?: InstalledRelease;
  pending?: { candidate: InstalledRelease; backup?: string; catalog?: { current: string; previous?: string } };
  failure?: { version: string; message: string; date: number };
};

export function readUpdateState(data: string) {
  return readJson<UpdateState>(join(data, "releases", "state.json")).then((state) => state ?? {});
}

export function writeUpdateState(data: string, state: UpdateState) {
  return writeJson(join(data, "releases", "state.json"), state);
}

export function compareVersions(left: string, right: string) {
  const a = left.split(".").map(Number);
  const b = right.split(".").map(Number);
  return a[0] - b[0] || a[1] - b[1] || a[2] - b[2];
}
