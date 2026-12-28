import { randomUUID } from "node:crypto";
import { cp, mkdir, mkdtemp, readdir, rename, rm, stat, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { readUpdateState } from "../../../../launcher/state";
import { catalog, readCatalog, type CatalogRepository, type CourseStorage } from "../../catalog/server/repository";
import { episodeKey, revisionPattern, slugPattern } from "../../catalog/server/layout";
import { exportZip, extractZip, pathsInCourse, UserError } from "./archives";
import { backupLimit, textLimit, uploadLimit } from "./limits";
import { version } from "../../../../package.json";

const backupId = /^\d{13}-[0-9a-f-]{36}$/;

export async function ensureWritable(data: string) {
  if ((await readUpdateState(data)).pending) throw new UserError("Une mise à jour est en cours.");
}

export class CourseAdministration {
  constructor(private readonly repository: CourseStorage) {}

  private get backupFolder() { return join(this.repository.data, "backups"); }

  async listBackups() {
    await mkdir(this.backupFolder, { recursive: true });
    const files = await readdir(this.backupFolder);
    return files.filter((file) => file.endsWith(".zip") && backupId.test(file.slice(0, -4)))
      .sort().reverse().map((file) => ({ id: file.slice(0, -4), date: Number(file.slice(0, 13)) }));
  }

  backupFile(id: string) {
    if (!backupId.test(id)) throw new UserError("Sauvegarde inconnue.");
    return Bun.file(join(this.backupFolder, `${id}.zip`), { type: "application/zip" });
  }

  async snapshot(course: string) {
    await mkdir(this.backupFolder, { recursive: true });
    const id = `${Date.now()}-${randomUUID()}`;
    const temporary = join(this.backupFolder, `.${id}.tmp`);
    try {
      await exportZip(course, temporary, version);
      await rename(temporary, join(this.backupFolder, `${id}.zip`));
      return id;
    } finally {
      await rm(temporary, { force: true });
    }
  }

  createBackup() {
    return this.repository.transaction(async (current) => {
      await ensureWritable(this.repository.data);
      return this.snapshot(current.course);
    });
  }

  async deleteBackup(id: string) {
    return this.repository.transaction(async () => {
      await ensureWritable(this.repository.data);
      const file = this.backupFile(id);
      if (!(await file.exists()) || !file.name) throw new UserError("Sauvegarde inconnue.");
      await rm(file.name);
    });
  }

  importText(file: File, key: string) {
    if (!episodeKey(key) || !/\.(bd|txt)$/i.test(file.name) || file.size > textLimit || file.size === 0) {
      throw new UserError("Choisissez un épisode et un fichier .bd ou .txt UTF-8 de 1 Mio maximum.");
    }
    return this.repository.transaction(async (current, publish) => {
      await ensureWritable(this.repository.data);
      if (!current.episodes.some((item) => `${item.language}/${item.slug}` === key)) throw new UserError("Épisode inconnu.");
      await this.validate(() => publish(async (course) => {
        await cp(current.course, course, { recursive: true });
        await writeFile(join(course, key, "episode.bd"), new Uint8Array(await file.arrayBuffer()));
        await pathsInCourse(course);
      }));
    });
  }

  deleteStory(slug: string, revision: string) {
    if (!slugPattern.test(slug) || !revisionPattern.test(revision)) throw new UserError("Sélectionnez une histoire à supprimer.");
    return this.repository.transaction(async (current, publish) => {
      await ensureWritable(this.repository.data);
      if (current.state.current !== revision) throw new UserError("Le catalogue a changé. Sélectionnez à nouveau l’histoire.");
      const translations = current.episodes.filter((item) => item.slug === slug);
      if (!translations.length) throw new UserError("Histoire inconnue.");

      await this.snapshot(current.course);
      await publish(async (course) => {
        await cp(current.course, course, { recursive: true });
        for (const { language } of translations) {
          await rm(join(course, language, slug), { recursive: true });
        }
      });
      return translations[0].title;
    });
  }

  async importZip(file: File, replace: boolean) {
    if (!/\.zip$/i.test(file.name) || file.size > uploadLimit) throw new UserError("Choisissez un ZIP de cours de 100 Mio maximum.");
    await this.stage(await file.arrayBuffer(), false, async (incoming) => {
      const episodes = await this.validate(() => readCatalog(incoming, randomUUID()));
      if (!episodes.length) throw new UserError("L’archive ne contient aucun cours valide.");
      await this.repository.transaction(async (current, publish) => {
        await ensureWritable(this.repository.data);
        const existing = new Set(current.episodes.map((item) => `${item.language}/${item.slug}`));
        const conflicts = episodes.filter((item) => existing.has(`${item.language}/${item.slug}`));
        if (conflicts.length && !replace) {
          throw new UserError(`Remplacement à confirmer : ${conflicts.slice(0, 8).map((item) => `${item.language}/${item.slug}`).join(", ")}.`);
        }
        await publish(async (course) => {
          await cp(current.course, course, { recursive: true });
          for (const item of episodes) {
            const key = `${item.language}/${item.slug}`;
            await rm(join(course, key), { recursive: true, force: true });
            await cp(join(incoming, key), join(course, key), { recursive: true });
          }
          await pathsInCourse(course);
        });
      });
    });
  }

  async restore(file: Blob) {
    if (file.size > backupLimit) throw new UserError("La sauvegarde dépasse la taille autorisée.");
    await this.stage(await file.arrayBuffer(), true, async (incoming) => {
      await this.validate(() => readCatalog(incoming, randomUUID()));
      await this.repository.transaction(async (current, publish) => {
        await ensureWritable(this.repository.data);
        await this.snapshot(current.course);
        await publish(async (course) => { await cp(incoming, course, { recursive: true }); });
      });
    });
  }

  private async stage<T>(bytes: ArrayBuffer, backup: boolean, operation: (course: string) => Promise<T>) {
    await mkdir(this.repository.data, { recursive: true });
    const stage = await mkdtemp(join(this.repository.data, ".import-"));
    try {
      await extractZip(bytes, stage, backup);
      return await operation(join(stage, "course"));
    } finally {
      await rm(stage, { recursive: true, force: true });
    }
  }

  private async validate<T>(operation: () => Promise<T>) {
    try {
      return await operation();
    } catch (error) {
      if (error instanceof UserError) throw error;
      if (error instanceof Error && !("code" in error)) {
        throw new UserError(error instanceof TypeError ? "Le cours doit être encodé en UTF-8." : error.message);
      }
      if ((error as NodeJS.ErrnoException).code === "ENOENT") throw new UserError("L’archive ne contient aucun cours valide.");
      throw error;
    }
  }
}

export const courseAdmin = new CourseAdministration(catalog);

export async function purgeUnusedRevisions(repository: CatalogRepository) {
  const savedRevisions = await readUpdateState(repository.data);
  if (savedRevisions.pending) return;
  await repository.transaction(async ({ state }) => {
    if ((await readUpdateState(repository.data)).pending) return;
    for (const folder of await readdir(repository.revisions)) {
      if ((!revisionPattern.test(folder) && !folder.startsWith(".stage-")) || [state.current, state.previous].includes(folder)) continue;
      const path = join(repository.revisions, folder);
      if (Date.now() - (await stat(path)).mtimeMs > 24 * 60 * 60 * 1000) await rm(path, { force: true, recursive: true });
    }
  });
}
