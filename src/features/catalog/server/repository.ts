import { randomUUID } from "node:crypto";
import { cp, mkdir, mkdtemp, readdir, readFile, rename, rm } from "node:fs/promises";
import { join, resolve } from "node:path";
import { languageCodes, parseEpisode, type Episode } from "@bdlearn/course-engine";
import { dataDirectory, readJson, writeJson } from "../../../../launcher/files";
import type { CourseReader } from "../ports";
import { episodeKey, mediaType, revisionPattern } from "./layout";

export type CatalogState = { current: string; previous?: string };
type CatalogEpisode = Episode & { previews: Record<string, string> };
export type Revision = { state: CatalogState; course: string; episodes: CatalogEpisode[] };

export interface CourseStorage {
  readonly data: string;
  transaction<T>(operation: (current: Revision, publish: (stage: Stage) => Promise<void>) => Promise<T>): Promise<T>;
}

export class CatalogRepository implements CourseReader, CourseStorage {
  private work: Promise<unknown> = Promise.resolve();
  private initialized?: Promise<void>;
  private cached?: { id: string; episodes: Promise<CatalogEpisode[]> };

  constructor(readonly data = dataDirectory(), private readonly seed = process.env.COURSE_SEED_DIR ?? resolve("course")) {}

  get pointer() { return join(this.data, "catalog.json"); }
  get revisions() { return join(this.data, "catalogs"); }

  initialize() {
    this.initialized ??= this.exclusive(async () => {
      if (await readJson<CatalogState>(this.pointer)) return;
      await this.publish(async (course) => { await cp(this.seed, course, { recursive: true }); });
    }).catch((error: unknown) => {
      this.initialized = undefined;
      throw error;
    });
    return this.initialized;
  }

  private exclusive<T>(operation: () => Promise<T>): Promise<T> {
    const next = this.work.then(operation);
    this.work = next.catch(() => undefined);
    return next;
  }

  async current(): Promise<Revision> {
    await this.initialize();
    const state = await readJson<CatalogState>(this.pointer);
    if (!state || !revisionPattern.test(state.current)) throw new Error("Révision de catalogue invalide.");
    const course = join(this.revisions, state.current, "course");
    if (this.cached?.id !== state.current) this.cached = { id: state.current, episodes: readCatalog(course, state.current) };
    return { state, course, episodes: await this.cached.episodes };
  }

  async list() {
    return (await this.current()).episodes.map(({ language, slug, number, title, description, cover, previews }) =>
      ({ language, slug, number, title, description, cover: previews[cover] ?? cover }));
  }

  async find(language: string, slug: string) {
    const { episodes } = await this.current();
    const match = episodes.find((item) => item.language === language && item.slug === slug);
    if (!match) return;
    const { previews, ...episode } = match;
    return { episode, previews, equivalents: episodes.filter((item) => item.slug === slug).map((item) => item.language) };
  }

  async media(revision: string, language: string, slug: string, name: string) {
    if (!episodeKey(`${language}/${slug}`) || !revisionPattern.test(revision)) return;
    const type = mediaType(name);
    if (!type) return;
    const { state, episodes } = await this.current();
    if (revision !== state.current && revision !== state.previous) return;
    if (revision === state.previous && !episodes.some((item) => item.language === language && item.slug === slug)) return;
    const file = Bun.file(join(this.revisions, revision, "course", language, slug, name), { type });
    if (await file.exists()) return file;
  }

  async transaction<T>(operation: (current: Revision, publish: (stage: Stage) => Promise<void>) => Promise<T>) {
    await this.initialize();
    return this.exclusive(async () => {
      const current = await this.current();
      return operation(current, (stage) => this.publish(stage, current.state));
    });
  }

  private async publish(stage: Stage, previous?: CatalogState) {
    await mkdir(this.revisions, { recursive: true });
    const staging = await mkdtemp(join(this.revisions, ".stage-"));
    const id = randomUUID();
    const target = join(this.revisions, id);
    const course = join(staging, "course");
    try {
      await mkdir(course);
      await stage(course);
      const episodes = await readCatalog(course, id);
      if (!previous && !episodes.length) throw new Error("Le catalogue initial doit contenir au moins un épisode.");
      await rename(staging, target);
      await writeJson(this.pointer, { current: id, previous: previous?.current });
      this.cached = { id, episodes: Promise.resolve(episodes) };
    } finally {
      await rm(staging, { recursive: true, force: true });
    }
  }
}

type Stage = (course: string) => Promise<void>;

export async function readCatalog(root: string, revision: string): Promise<CatalogEpisode[]> {
  const episodes: CatalogEpisode[] = [];
  for (const language of await readdir(root, { withFileTypes: true })) {
    if (!language.isDirectory()) throw new Error(`Dossier de langue invalide : ${language.name}.`);
    for (const folder of await readdir(join(root, language.name), { withFileTypes: true })) {
      const key = `${language.name}/${folder.name}`;
      if (!folder.isDirectory() || !episodeKey(key)) throw new Error(`Dossier d’épisode invalide : ${key}.`);
      const directory = join(root, key);
      const entries = await readdir(directory, { withFileTypes: true });
      const assets = new Map<string, string>();
      for (const entry of entries) {
        if (!entry.isFile() || (entry.name !== "episode.bd" && !mediaType(entry.name))) {
          throw new Error(`Fichier de cours invalide : ${key}/${entry.name}.`);
        }
        if (entry.name !== "episode.bd") assets.set(entry.name, `/media/${revision}/${key}/${encodeURIComponent(entry.name)}`);
      }
      const path = `course/${key}/episode.bd`;
      if (!entries.some((entry) => entry.name === "episode.bd")) throw new Error(`Fichier manquant : ${path}.`);
      const source = new TextDecoder("utf-8", { fatal: true }).decode(await readFile(join(directory, "episode.bd")));
      const episode = parseEpisode(path, source, assets);
      const previews: Record<string, string> = {};
      for (const image of [episode.cover, ...episode.panels.map((panel) => panel.image)]) {
        const name = decodeURIComponent(image.slice(image.lastIndexOf("/") + 1));
        const preview = assets.get(name.replace(/\.[^.]+$/, ".preview.webp"));
        if (preview && preview !== image) previews[image] = preview;
      }
      episodes.push({ ...episode, previews });
    }
  }
  return episodes.sort((left, right) => left.number - right.number
    || languageCodes.indexOf(left.language) - languageCodes.indexOf(right.language)
    || left.slug.localeCompare(right.slug));
}

export const catalog = new CatalogRepository();
