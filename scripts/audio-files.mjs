import { execFile } from "node:child_process";
import { link, mkdtemp, rm, stat } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";
import { audioFilename } from "@bdlearn/course-engine";

const execute = promisify(execFile);

export function missingAudio(episode) {
  const dialogues = episode.panels.flatMap((panel) => panel.dialogues);
  return [
    ...dialogues.filter((entry) => !entry.audio).map((entry) => ({
      entry, filename: audioFilename("replique", entry.id),
    })),
    ...episode.vocabulary.filter((entry) => !entry.audio).map((entry) => ({
      entry, filename: audioFilename("mot", entry.id),
    })),
  ];
}

export async function writeAudio(folder, filename, voice, text, synthesize = synthesizeWithEdge) {
  const destination = join(folder, filename);
  try {
    await stat(destination);
    return false;
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }

  const temporary = await mkdtemp(join(folder, ".bdlearn-audio-"));
  const file = join(temporary, filename);
  try {
    await synthesize(file, voice, text);
    if ((await stat(file)).size === 0) throw new Error("Le moteur a renvoyé un fichier vide.");
    try {
      await link(file, destination);
      return true;
    } catch (error) {
      if (error.code === "EEXIST") return false;
      throw error;
    }
  } finally {
    await rm(temporary, { recursive: true, force: true });
  }
}

async function synthesizeWithEdge(file, voice, text) {
  await execute("edge-tts", ["--voice", voice, "--text=" + text, "--write-media", file], {
    timeout: 30_000,
  });
}
