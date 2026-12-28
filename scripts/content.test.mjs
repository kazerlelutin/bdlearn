import assert from "node:assert/strict";
import {
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  rm,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, test } from "bun:test";

let testFolder;
afterEach(async () => {
  if (testFolder) await rm(testFolder, { recursive: true, force: true });
  testFolder = undefined;
});
import { missingAudio, writeAudio } from "../scripts/audio-files.mjs";
import { readEpisodes } from "../scripts/course-files.mjs";
import { parseEpisode } from "@bdlearn/course-engine";

const path = "course/zh-TW/essai/episode.bd";
const sample = `# À la maison
! format: 1
! numero: 2
! cover: case.png
La famille prépare le dîner.

## bd
[01]
image: case.png
alt: Une table
:: replique bonjour
texte: 你好
romanisation: Nǐ hǎo
fr: Bonjour
:: fin

## grammaire
:: regle salut
titre: Dire bonjour
explication: Une salutation.
repliques: @bonjour
:: fin

## vocabulaire
:: mot merci
texte: 謝謝
romanisation: Xièxie
fr: Merci
:: fin
`;

test("charge un épisode UTF-8 et choisit les pistes par priorité", () => {
  const withRecording = sample
    .replace("fr: Bonjour", "fr: Bonjour\naudio: voix.wav")
    .replaceAll("\n", "\r\n");
  const assets = new Map([
    ["case.png", "case.png"],
    ["voix.wav", "recording"],
    ["replique-bonjour.mp3", "generated"],
    ["mot-merci.mp3", "word"],
  ]);
  const episode = parseEpisode(path, "\uFEFF" + withRecording, assets);
  assert.equal(episode.language, "zh-TW");
  assert.equal(episode.slug, "essai");
  assert.equal(episode.panels[0].dialogues[0].audio, "recording");
  assert.equal(episode.vocabulary[0].audio, "word");
  assert.deepEqual(episode.grammar[0].references, ["bonjour"]);
  assert.deepEqual(missingAudio(episode), []);
});

test("signale le chemin et la ligne pour une référence ou une image introuvable", () => {
  const assets = new Map([["case.png", "case.png"]]);
  assert.throws(
    () => parseEpisode(path, sample.replace("@bonjour", "@absent"), assets),
    /episode\.bd:21 — Réplique introuvable : @absent/,
  );
  assert.throws(
    () =>
      parseEpisode(
        path,
        sample.replace("image: case.png", "image: absente.png"),
        assets,
      ),
    /episode\.bd:9 — Fichier introuvable : absente\.png/,
  );
});

test("découvre un épisode ajouté et résout les médias dans son dossier", async () => {
  const root = await mkdtemp(join(tmpdir(), "bdlearn-course-"));
  testFolder = root;
  const folder = join(root, "zh-TW", "essai");
  await mkdir(folder, { recursive: true });
  await writeFile(join(folder, "episode.bd"), sample);
  await writeFile(join(folder, "case.png"), "");
  await writeFile(join(folder, "mot-merci.mp3"), "");
  const episodes = await Array.fromAsync(readEpisodes(root));
  assert.equal(episodes.length, 1);
  assert.equal(episodes[0].episode.title, "À la maison");
  assert.deepEqual(
    missingAudio(episodes[0].episode).map(({ filename }) => filename),
    ["replique-bonjour.mp3"],
  );
});

test("génère seulement les pistes manquantes et libère les fichiers temporaires", async () => {
  const folder = await mkdtemp(join(tmpdir(), "bdlearn-audio-test-"));
  testFolder = folder;
  const filename = "replique-bonjour.mp3";
  const synthesize = (file, voice, text) => writeFile(file, `${voice} ${text}`);

  assert.equal(
    await writeAudio(folder, filename, "voice", "你好", synthesize),
    true,
  );
  assert.equal(
    await writeAudio(folder, filename, "voice", "再見", synthesize),
    false,
  );
  assert.equal(await readFile(join(folder, filename), "utf8"), "voice 你好");
  await assert.rejects(
    writeAudio(folder, "mot-merci.mp3", "voice", "謝謝", () =>
      Promise.reject(new Error("Service indisponible")),
    ),
    /Service indisponible/,
  );
  assert.deepEqual(await readdir(folder), [filename]);
});
