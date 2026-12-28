import { createWriteStream } from "node:fs";
import { mkdir, open, readdir, readFile, stat } from "node:fs/promises";
import { dirname, join } from "node:path";
import { pipeline } from "node:stream/promises";
import { fromBuffer, type Entry, type ZipFile } from "yauzl";
import { ZipFile as ZipWriter } from "yazl";
import { episodeKey, mediaType } from "../../catalog/server/layout";

import { backupLimit, textLimit, uploadLimit } from "./limits";

const expandedLimit = 200 * 1024 * 1024;
const entryLimit = 32 * 1024 * 1024;
const countLimit = 5000;

export class UserError extends Error {}

export async function pathsInCourse(course: string) {
  const files: string[] = [];
  let size = 0;
  for (const language of await readdir(course)) {
    for (const slug of await readdir(join(course, language))) {
      for (const name of await readdir(join(course, language, slug))) {
        const path = `course/${language}/${slug}/${name}`;
        size += (await stat(join(dirname(course), path))).size;
        files.push(path);
      }
    }
  }
  if (size > expandedLimit || files.length > countLimit) throw new UserError("Le catalogue dépasse la taille maximale d’une sauvegarde.");
  return files;
}

export async function exportZip(course: string, destination: string, version: string) {
  const files = await pathsInCourse(course);
  const zip = new ZipWriter();
  zip.addBuffer(Buffer.from(JSON.stringify({ format: 1, version })), "manifest.json");
  if (!files.length) zip.addEmptyDirectory("course/");
  for (const file of files) zip.addFile(join(dirname(course), file), file, { compress: file.endsWith(".bd") });
  const writing = pipeline(zip.outputStream, createWriteStream(destination, { flags: "wx", mode: 0o600 }));
  zip.end();
  await writing;
}

function allowedEntry(entry: Entry, backup: boolean) {
  const path = entry.fileName;
  const mode = (entry.externalFileAttributes >>> 16) & 0o170000;
  const directory = path.endsWith("/");
  if (path.includes("\\") || path.startsWith("/") || (mode !== 0 && mode !== (directory ? 0o040000 : 0o100000))) return false;
  if (backup && path === "manifest.json") return true;
  const parts = path.split("/");
  if (directory) {
    parts.pop();
    if (parts.length === 1) return parts[0] === "course";
    if (parts.length === 2) return parts[0] === "course" && Boolean(episodeKey(`${parts[1]}/placeholder`));
    return parts.length === 3 && parts[0] === "course" && Boolean(episodeKey(`${parts[1]}/${parts[2]}`));
  }
  return parts.length === 4 && parts[0] === "course" && Boolean(episodeKey(`${parts[1]}/${parts[2]}`))
    && (parts[3] === "episode.bd" || Boolean(mediaType(parts[3])));
}

async function checkMedia(path: string) {
  const file = await open(path, "r");
  const buffer = Buffer.alloc(32);
  try {
    await file.read(buffer, 0, buffer.length, 0);
  } finally {
    await file.close();
  }
  const header = buffer.toString("ascii");
  const iso = header.slice(4, 8) === "ftyp";
  const riff = header.startsWith("RIFF");
  const extension = path.slice(path.lastIndexOf(".") + 1);
  const signatures: Record<string, boolean> = {
    png: buffer.subarray(0, 8).toString("hex") === "89504e470d0a1a0a",
    jpg: buffer.subarray(0, 3).toString("hex") === "ffd8ff",
    webp: riff && header.slice(8, 12) === "WEBP",
    avif: iso && /avif|avis/.test(header.slice(8)),
    mp3: header.startsWith("ID3") || (buffer[0] === 255 && (buffer[1] & 224) === 224),
    wav: riff && header.slice(8, 12) === "WAVE",
    ogg: header.startsWith("OggS"),
    m4a: iso,
  };
  if (!signatures[extension === "jpeg" ? "jpg" : extension]) {
    throw new UserError(`Le contenu de ${path.split("/").pop()} ne correspond pas à son format.`);
  }
}

function openArchive(bytes: ArrayBuffer): Promise<ZipFile> {
  return new Promise((resolve, reject) => {
    fromBuffer(Buffer.from(bytes), { lazyEntries: true, strictFileNames: true, validateEntrySizes: true },
      (error, zip) => error ? reject(error) : resolve(zip));
  });
}

function extract(zip: ZipFile, destination: string, backup: boolean) {
  return new Promise<void>((resolve, reject) => {
    const seen = new Set<string>();
    let total = 0;
    zip.once("error", reject);
    zip.once("end", resolve);
    zip.on("entry", (entry: Entry) => {
      const path = entry.fileName;
      const limit = path.endsWith(".bd") || path === "manifest.json" ? textLimit : entryLimit;
      total += entry.uncompressedSize;
      if (!allowedEntry(entry, backup) || seen.has(path) || entry.uncompressedSize > limit || total > expandedLimit) {
        reject(new UserError("Le ZIP contient un chemin, un doublon ou une taille non autorisés."));
        return;
      }
      seen.add(path);
      if (path.endsWith("/")) {
        void mkdir(join(destination, path), { recursive: true }).then(() => zip.readEntry()).catch(reject);
        return;
      }
      const target = join(destination, path);
      zip.openReadStream(entry, (error, input) => {
        if (error) {
          reject(error);
          return;
        }
        void (async () => {
          await mkdir(dirname(target), { recursive: true });
          await pipeline(input, createWriteStream(target, { flags: "wx" }));
          if (mediaType(path.split("/").at(-1)!)) await checkMedia(target);
          zip.readEntry();
        })().catch(reject);
      });
    });
    zip.readEntry();
  });
}

export async function extractZip(bytes: ArrayBuffer, destination: string, backup: boolean) {
  if (bytes.byteLength > (backup ? backupLimit : uploadLimit)) throw new UserError("Le fichier dépasse la limite autorisée.");
  let zip: ZipFile | undefined;
  try {
    zip = await openArchive(bytes);
    if (zip.entryCount > countLimit + 1) throw new UserError("Le ZIP contient trop de fichiers.");
    await extract(zip, destination, backup);
    if (backup) {
      const manifest: unknown = JSON.parse(await readFile(join(destination, "manifest.json"), "utf8"));
      if (!manifest || typeof manifest !== "object" || !("format" in manifest) || manifest.format !== 1) {
        throw new UserError("Version de sauvegarde incompatible.");
      }
    }
  } catch (error) {
    if (error instanceof UserError) throw error;
    if (["ENOSPC", "EACCES", "EROFS"].includes((error as NodeJS.ErrnoException).code ?? "")) throw error;
    throw new UserError(backup ? "Le ZIP n’est pas une sauvegarde BDlearn valide." : "Le ZIP de cours est invalide.");
  } finally {
    zip?.close();
  }
}
