import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { isLanguage, languages } from "@bdlearn/course-engine";
import { readEpisodes } from "./course-files.mjs";
import { missingAudio, writeAudio } from "./audio-files.mjs";

async function generate(args) {
  const [language, slug] = args;
  if (args.length && (args.length !== 2 || !isLanguage(language) || !/^[a-z0-9][a-z0-9-]*$/.test(slug))) {
    throw new Error("Usage : npm run audio:generate [-- <langue> <episode>]");
  }

  const jobs = [];
  let found = false;
  for await (const { folder, episode } of readEpisodes()) {
    if (language && (episode.language !== language || episode.slug !== slug)) continue;
    found = true;
    for (const { entry, filename } of missingAudio(episode)) {
      jobs.push({ folder, filename, episode, entry });
    }
  }
  if (!found && language) throw new Error(`Épisode introuvable : ${language}/${slug}.`);
  if (!jobs.length) {
    console.log("Aucun fichier audio manquant.");
    return;
  }

  try {
    await promisify(execFile)("edge-tts", ["--version"], { timeout: 10_000 });
  } catch (error) {
    if (error.code === "ENOENT") {
      throw new Error("Commande edge-tts introuvable. Installe-la avec pipx install edge-tts, puis relance la génération.");
    }
    throw error;
  }

  let created = 0;
  let failed = 0;
  async function render(job) {
    const { folder, filename, episode, entry } = job;
    const label = `${episode.language}/${episode.slug}/${filename}`;
    try {
      if (await writeAudio(folder, filename, languages[episode.language].edge, entry.text)) {
        console.log(label);
        created += 1;
      }
    } catch (error) {
      console.error(`${label} — ${error.stderr?.trim().split("\n").at(-1) || error.message}`);
      failed += 1;
    }
  }

  for (let start = 0; start < jobs.length; start += 3) {
    await Promise.all(jobs.slice(start, start + 3).map(render));
  }

  console.log(`${created} fichier(s) créé(s), ${failed} échec(s).`);
  if (failed) process.exitCode = 1;
}

try {
  await generate(process.argv.slice(2));
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
