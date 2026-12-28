import { randomUUID } from "node:crypto";
import { cp, mkdir, mkdtemp, readdir, rename, rm, stat, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { inspectEpisode, parseEpisode, type Language } from "@bdlearn/course-engine";
import { readUpdateState } from "../../../../launcher/state";
import { catalog, readCatalog, type CatalogRepository, type CourseStorage } from "../../catalog/server/repository";
import { revisionPattern, slugPattern } from "../../catalog/server/layout";
import { exportZip, extractZip, pathsInCourse, UserError } from "./archives";
import { identifyEpisode } from "./identify-episode";
import { backupLimit, textLimit, uploadLimit } from "./limits";
import { version } from "../../../../package.json";

const backupId = /^\d{13}-[0-9a-f-]{36}$/;
type CourseImport = { added: number; updated: number; episode?: { title: string; language: Language } };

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

  importFile(file: File): Promise<CourseImport> {
    if (/\.zip$/i.test(file.name)) return this.importZip(file);
    if (/\.(bd|txt)$/i.test(file.name)) return this.importText(file);
    throw new UserError("Choisissez un fichier .zip, .bd ou .txt.");
  }

  private async importText(file: File) {
    if (file.size > textLimit || file.size === 0) throw new UserError("Choisissez un fichier texte de 1 Mio maximum.");
    const bytes = new Uint8Array(await file.arrayBuffer());
    const source = await this.validate(() => new TextDecoder("utf-8", { fatal: true }).decode(bytes));
    const document = await this.validate(() => inspectEpisode(file.name, source));

    return this.repository.transaction(async (current, publish) => {
      await ensureWritable(this.repository.data);
      const { language, slug } = identifyEpisode(document, current.episodes);
      const key = `${language}/${slug}`;
      const files = await readdir(join(current.course, key));
      const assets = new Map(files.map((name) => [name, name]));
      await this.validate(() => parseEpisode(`course/${key}/episode.bd`, source, assets));

      await publish(async (course) => {
        await cp(current.course, course, { recursive: true });
        await writeFile(join(course, key, "episode.bd"), bytes);
        await pathsInCourse(course);
        await this.snapshot(current.course);
      });
      return { added: 0, updated: 1, episode: { title: document.title, language } };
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

  private async importZip(file: File) {
    if (file.size > uploadLimit) throw new UserError("Choisissez un ZIP de cours de 100 Mio maximum.");
    return this.stage(await file.arrayBuffer(), false, async (incoming) => {
      const episodes = await this.validate(() => readCatalog(incoming, randomUUID()));
      if (!episodes.length) throw new UserError("L’archive ne contient aucun cours valide.");
      return this.repository.transaction(async (current, publish) => {
        await ensureWritable(this.repository.data);
        const existing = new Set(current.episodes.map((item) => `${item.language}/${item.slug}`));
        const updated = episodes.filter((item) => existing.has(`${item.language}/${item.slug}`)).length;
        await publish(async (course) => {
          await cp(current.course, course, { recursive: true });
          for (const item of episodes) {
            const key = `${item.language}/${item.slug}`;
            await rm(join(course, key), { recursive: true, force: true });
            await cp(join(incoming, key), join(course, key), { recursive: true });
          }
          await pathsInCourse(course);
          if (updated) await this.snapshot(current.course);
        });
        return { added: episodes.length - updated, updated };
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

  private async validate<T>(operation: () => T | Promise<T>) {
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
