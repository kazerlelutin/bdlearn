import { afterEach, expect, test } from "bun:test";
import { createHash } from "node:crypto";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { create } from "tar";
import { downloadRelease, type Release, type ReleaseSource } from "./releases";

let temporary: string | undefined;
afterEach(async () => {
  if (temporary) await rm(temporary, { recursive: true, force: true });
});

const release: Release = {
  version: "1.2.3",
  notes: "",
  archive: { id: 1, name: "bdlearn-v1.2.3.tar.gz" },
  checksums: { id: 2, name: "checksums.txt" },
};

async function fixture(corrupt: boolean) {
  temporary = await mkdtemp(join(tmpdir(), "bdlearn-release-test-"));
  await mkdir(join(temporary, ".output/server"), { recursive: true });
  await mkdir(join(temporary, "course"));
  await writeFile(join(temporary, ".output/VERSION"), "1.2.3\n");
  await writeFile(join(temporary, ".output/server/index.mjs"), "// Artefact de test");
  const path = join(temporary, "fixture.tar.gz");
  await create({ gzip: true, cwd: temporary, file: path }, [".output", "course"]);
  const archive = Bun.file(path);
  const digest = corrupt ? "0".repeat(64) : createHash("sha256").update(Buffer.from(await archive.arrayBuffer())).digest("hex");
  const source: ReleaseSource = {
    latest: async () => release,
    download: async (asset) => asset.id === release.archive.id
      ? new Response(archive)
      : new Response(`${digest}  ${release.archive.name}\n`),
  };
  return { root: temporary, source };
}

test("vérifie et prépare un artefact de release", async () => {
  const { root, source } = await fixture(false);
  const destination = await downloadRelease(source, release, root);
  expect(await Bun.file(join(destination, ".output/VERSION")).text()).toBe("1.2.3\n");
});

test("l’empreinte erronée interrompt la préparation avant extraction", async () => {
  const { root, source } = await fixture(true);
  await expect(downloadRelease(source, release, root)).rejects.toThrow("empreinte");
  expect(await Bun.file(join(root, "app/.output/VERSION")).exists()).toBe(false);
});
