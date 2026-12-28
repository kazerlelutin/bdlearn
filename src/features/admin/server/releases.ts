import { createWriteStream } from "node:fs";
import { mkdir, mkdtemp, readFile, rename, rm, stat } from "node:fs/promises";
import { join } from "node:path";
import { Readable, Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import { createGunzip } from "node:zlib";
import { createHash } from "node:crypto";
import { x as extractTar } from "tar";
import { compareVersions, releasePattern, restartCode, readUpdateState, writeUpdateState } from "../../../../launcher/state";
import { version } from "../../../../package.json";
import { catalog } from "../../catalog/server/repository";
import { UserError } from "./archives";
import { courseAdmin, ensureWritable } from "./courses";

type Asset = { id: number; name: string };
export type Release = { version: string; notes: string; archive: Asset; checksums: Asset };
export interface ReleaseSource {
  latest(): Promise<Release | undefined>;
  download(asset: Asset): Promise<Response>;
}

const defaultRepository = "kazerlelutin/bdlearn";
const apiBase = "https://api.github.com/repos";
const archiveLimit = 200 * 1024 * 1024;

export async function boundedBytes(response: { body: ReadableStream<Uint8Array> | null; headers: Headers }, limit: number) {
  if (Number(response.headers.get("content-length")) > limit) throw new UserError("Le fichier dépasse la limite autorisée.");
  if (!response.body) return new Uint8Array();
  const reader = response.body.getReader();
  const parts: Uint8Array[] = [];
  let length = 0;
  try {
    for (let result = await reader.read(); !result.done; result = await reader.read()) {
      length += result.value.byteLength;
      if (length > limit) throw new UserError("Le fichier dépasse la limite autorisée.");
      parts.push(result.value);
    }
    const buffer = new Uint8Array(length);
    let offset = 0;
    for (const part of parts) {
      buffer.set(part, offset);
      offset += part.length;
    }
    return buffer;
  } finally {
    await reader.cancel();
  }
}

export class GitHubReleases implements ReleaseSource {
  constructor(
    private readonly token = process.env.GITHUB_TOKEN,
    private readonly repository = defaultRepository,
    private readonly request = fetch,
  ) {}

  private headers(accept: string) {
    return {
      Accept: accept,
      "User-Agent": "BDlearn",
      ...(this.token ? { Authorization: `Bearer ${this.token}` } : {}),
    };
  }

  async latest() {
    const response = await this.request(`${apiBase}/${this.repository}/releases/latest`, {
      headers: this.headers("application/vnd.github+json"),
      signal: AbortSignal.timeout(10_000),
    });
    if (response.status === 404) {
      if (!this.token) throw new UserError("Configurez GITHUB_TOKEN pour consulter les releases du dépôt privé.");
      return;
    }
    if (!response.ok) throw new UserError(`GitHub n’a pas pu lire les releases (HTTP ${response.status}).`);
    const value = JSON.parse(new TextDecoder().decode(await boundedBytes(response, 1024 * 1024)));
    const tag = typeof value.tag_name === "string" ? value.tag_name : "";
    const release = tag.startsWith("v") ? tag.slice(1) : "";
    if (!releasePattern.test(release) || value.prerelease || value.draft) throw new UserError("La release GitHub est incompatible.");
    const assets: Asset[] = Array.isArray(value.assets) ? value.assets : [];
    const archive = assets.find((asset) => asset?.name === `bdlearn-v${release}.tar.gz` && Number.isSafeInteger(asset.id));
    const checksums = assets.find((asset) => asset?.name === "checksums.txt" && Number.isSafeInteger(asset.id));
    if (!archive || !checksums) throw new UserError("L’archive ou son empreinte manque dans la release GitHub.");
    return { version: release, archive, checksums, notes: typeof value.body === "string" ? value.body.slice(0, 8000) : "" };
  }

  async download(asset: Asset) {
    const options = { signal: AbortSignal.timeout(120_000), redirect: "manual" as const };
    let response = await this.request(`${apiBase}/${this.repository}/releases/assets/${asset.id}`, {
      ...options, headers: this.headers("application/octet-stream"),
    });
    if (response.status >= 300 && response.status < 400) {
      const redirect = new URL(response.headers.get("location") ?? "https://invalid.invalid");
      if (redirect.protocol !== "https:" || !["release-assets.githubusercontent.com", "objects.githubusercontent.com", "github-releases.githubusercontent.com"].includes(redirect.hostname)) {
        throw new UserError("GitHub a renvoyé une adresse de téléchargement inattendue.");
      }
      response = await this.request(redirect, options);
    }
    if (!response.ok || !response.body) throw new UserError(`Téléchargement de la release impossible (HTTP ${response.status}).`);
    return response;
  }
}

function limitStream(max: number) {
  let total = 0;
  return new Transform({
    transform(chunk: Buffer, _encoding, callback) {
      total += chunk.byteLength;
      if (total > max) callback(new UserError("L’archive de release dépasse la limite autorisée."));
      else callback(null, chunk);
    },
  });
}

export async function downloadRelease(source: ReleaseSource, release: Release, stage: string) {
  const sums = new TextDecoder().decode(await boundedBytes(await source.download(release.checksums), 16_384));
  const entries = sums.split(/\r?\n/).map((line) => /^([0-9a-f]{64}) [ *](.+)$/.exec(line));
  const expected = entries.find((entry) => entry?.[2] === release.archive.name)?.[1];
  if (!expected) throw new UserError("Empreinte SHA-256 absente.");
  const response = await source.download(release.archive);
  const archive = join(stage, "release.tar.gz");
  const hash = createHash("sha256");
  const digest = new Transform({
    transform(chunk: Buffer, _encoding, callback) {
      hash.update(chunk);
      callback(null, chunk);
    },
  });
  const reader = response.body?.getReader();
  if (!reader) throw new UserError("Archive de release vide.");
  try {
    const input = Readable.from((async function* () {
      for (let value = await reader.read(); !value.done; value = await reader.read()) yield value.value;
    })());
    await pipeline(input, limitStream(archiveLimit), digest, createWriteStream(archive, { flags: "wx" }));
  } finally {
    await reader.cancel();
  }
  if (hash.digest("hex") !== expected) throw new UserError("L’empreinte de l’archive de release est incorrecte.");

  const destination = join(stage, "app");
  await mkdir(destination);
  let incompatible = false;
  await pipeline(
    Bun.file(archive).stream(),
    createGunzip(),
    limitStream(450 * 1024 * 1024),
    extractTar({
      cwd: destination,
      strict: true,
      filter(path, entry) {
        const name = path.replace(/^\.\//, "").replace(/\/$/, "");
        const clean = name.split("/").every((part) => part && part !== "." && part !== ".." && !part.includes("\\"));
        const allowed = clean && (name === ".output" || name.startsWith(".output/") || name === "course" || name.startsWith("course/"))
          && ["File", "Directory", "OldFile"].includes("type" in entry ? entry.type : "");
        if (!allowed) incompatible = true;
        return allowed;
      },
    }),
  );
  if (incompatible) throw new UserError("La structure de l’archive de release est incompatible.");
  const stamped = (await readFile(join(destination, ".output", "VERSION"), "utf8")).trim();
  const entry = await stat(join(destination, ".output", "server", "index.mjs"));
  if (stamped !== release.version || !entry.isFile()) throw new UserError("L’archive ne correspond pas à la version annoncée.");
  return destination;
}

export const releaseSource = new GitHubReleases();

export async function prepareUpdate(expected: string, source: ReleaseSource = releaseSource) {
  if (process.env.BDLEARN_LAUNCHER !== "1") throw new UserError("Les mises à jour sont disponibles dans le serveur de production.");
  const release = await source.latest();
  if (!release || expected !== release.version || compareVersions(release.version, version) <= 0) {
    throw new UserError("La version proposée a changé. Vérifiez à nouveau les mises à jour.");
  }
  const folder = join(catalog.data, "releases");
  await mkdir(folder, { recursive: true });
  const stage = await mkdtemp(join(folder, ".download-"));
  try {
    const candidate = await downloadRelease(source, release, stage);
    await catalog.transaction(async ({ state, course }) => {
      await ensureWritable(catalog.data);
      const backup = await courseAdmin.snapshot(course);
      const target = join(folder, release.version);
      await rm(target, { recursive: true, force: true });
      await rename(candidate, target);
      const update = await readUpdateState(catalog.data);
      await writeUpdateState(catalog.data, {
        ...update,
        pending: { candidate: { version: release.version, source: "release" }, backup, catalog: state },
      });
    });
  } finally {
    await rm(stage, { recursive: true, force: true });
  }
}

export function restartForUpdate() {
  setTimeout(() => process.exit(restartCode), 500).unref();
}
