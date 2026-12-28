import { expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import { cp, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { CatalogRepository } from "../../catalog/server/repository";
import { CourseAdministration } from "./courses";

test("supprime les traductions ciblées et restaure un catalogue vide", async () => {
  const root = await mkdtemp(join(tmpdir(), "bdlearn-delete-story-"));
  try {
    const seed = join(root, "seed");
    const data = join(root, "data");
    await cp("course", seed, { recursive: true });
    await cp(join(seed, "ja", "encore-une-tasse"), join(seed, "ja", "autre-histoire"), { recursive: true });
    const repository = new CatalogRepository(data, seed);
    const admin = new CourseAdministration(repository);
    const initial = await repository.current();

    await expect(admin.deleteStory("encore-une-tasse", randomUUID())).rejects.toThrow("Le catalogue a changé");
    expect(await admin.listBackups()).toEqual([]);
    await admin.deleteStory("encore-une-tasse", initial.state.current);
    expect((await repository.list()).map(({ slug }) => slug)).toEqual(["autre-histoire"]);
    const [fullBackup] = await admin.listBackups();

    await admin.deleteStory("autre-histoire", (await repository.current()).state.current);
    const emptyBackup = await admin.createBackup();
    await admin.restore(admin.backupFile(fullBackup.id));
    expect(await repository.list()).toHaveLength(6);
    await admin.restore(admin.backupFile(emptyBackup));
    expect(await new CatalogRepository(data, seed).list()).toEqual([]);
  } finally {
    await rm(root, { force: true, recursive: true });
  }
});
