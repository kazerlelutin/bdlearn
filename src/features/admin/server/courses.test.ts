import { expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import { cp, mkdtemp, readFile, rm } from "node:fs/promises";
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

test("reconnaît une traduction et exige un identifiant si deux épisodes se ressemblent", async () => {
  const root = await mkdtemp(join(tmpdir(), "bdlearn-import-text-"));
  try {
    const seed = join(root, "seed");
    await cp("course", seed, { recursive: true });
    await cp(join(seed, "ja", "encore-une-tasse"), join(seed, "ja", "copie"), { recursive: true });
    const repository = new CatalogRepository(join(root, "data"), seed);
    const admin = new CourseAdministration(repository);
    const zh = await readFile(join(seed, "zh-CN", "encore-une-tasse", "episode.bd"), "utf8");
    const renamed = zh.replace(/^# .+/m, "# Encore une tasse chaude");

    expect(await admin.importFile(new File([renamed], "episode.txt"))).toEqual({
      added: 0, updated: 1, episode: { language: "zh-CN", title: "Encore une tasse chaude" },
    });
    expect((await repository.find("zh-TW", "encore-une-tasse"))?.episode.title).toBe("Encore une tasse");
    expect(await admin.listBackups()).toHaveLength(1);

    const jp = await readFile(join(seed, "ja", "copie", "episode.bd"), "utf8");
    const before = (await repository.current()).state;
    await expect(admin.importFile(new File([jp], "episode.bd"))).rejects.toThrow("Épisode impossible à identifier");
    expect((await repository.current()).state).toEqual(before);
    expect(await admin.listBackups()).toHaveLength(1);

    const identified = jp.replace("! format: 1", "! format: 1\n! episode: ja/copie").replace(/^# .+/m, "# Histoire identifiée");
    await admin.importFile(new File([identified], "episode.bd"));
    expect((await repository.find("ja", "copie"))?.episode.title).toBe("Histoire identifiée");
    expect((await repository.find("ja", "encore-une-tasse"))?.episode.title).toBe("Encore une tasse");
  } finally {
    await rm(root, { force: true, recursive: true });
  }
});
