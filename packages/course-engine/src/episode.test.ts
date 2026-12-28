import { expect, test } from "bun:test";
import fc from "fast-check";
import { audioFilename, inspectEpisode, languageCodes, parseEpisode } from "./index";

const word = fc.string({ unit: "grapheme", minLength: 1, maxLength: 16 })
  .map((text) => `début ${text.replace(/[\r\n]/g, " ")} fin`);
const id = fc.stringMatching(/^[a-z][a-z0-9-]{0,16}$/);
const baseAssets = new Map([["case.png", "/images/case.png"]]);

function document(number: number, entry: string, text: string, audio?: string) {
  return `# Épisode
! format: 1
! numero: ${number}
! cover: case.png
La description
## bd
[01]
image: case.png
alt: Une case
:: replique ${entry}
texte: ${text}
romanisation: Une lecture
fr: Une traduction
${audio ? `audio: ${audio}\n` : ""}:: fin
## grammaire
:: regle exemple
titre: La règle
explication: Une explication
repliques: @${entry}
:: fin
`;
}

test("un épisode valide conserve son identité, ses textes et ses références en LF ou CRLF", () => {
  fc.assert(fc.property(fc.constantFrom(...languageCodes), id, id, word, fc.integer({ min: 1 }), fc.boolean(),
    (language, slug, entry, text, number, windows) => {
      const source = document(number, entry, text);
      const episode = parseEpisode(`course/${language}/${slug}/episode.bd`, windows ? "\uFEFF" + source.replaceAll("\n", "\r\n") : source, baseAssets);
      expect(episode).toMatchObject({ language, slug, number });
      expect(episode.panels[0].dialogues[0].text).toBe(text);
      expect(episode.grammar[0].references).toEqual([entry]);
    }));
});

test("l’audio explicite prime sur la piste nommée, puis la synthèse peut prendre le relais", () => {
  fc.assert(fc.property(id, fc.boolean(), fc.boolean(), (entry, recorded, generated) => {
    const assets = new Map(baseAssets);
    if (recorded) assets.set("piste.ogg", "recorded");
    if (generated) assets.set(audioFilename("replique", entry), "generated");
    const result = parseEpisode("course/ja/test/episode.bd", document(1, entry, "こんにちは", recorded ? "piste.ogg" : undefined), assets);
    const expected = recorded ? "recorded" : generated ? "generated" : undefined;
    expect(result.panels[0].dialogues[0].audio).toBe(expected);
  }));
});

test("une référence inconnue et une image absente donnent le chemin et la ligne", () => {
  fc.assert(fc.property(id, (entry) => {
    const path = "course/ja/test/episode.bd";
    const source = document(1, entry, "こんにちは");
    expect(() => parseEpisode(path, source.replace(`@${entry}`, `@${entry}-absent`), baseAssets)).toThrow(/episode\.bd:19 — Réplique introuvable/);
    expect(() => parseEpisode(path, source.replace("image: case.png", "image: absente.png"), baseAssets)).toThrow(/episode\.bd:8 — Fichier introuvable/);
  }));
});

test("l’identifiant déclaré est lisible avant l’import et doit correspondre au dossier", () => {
  fc.assert(fc.property(fc.constantFrom(...languageCodes), id, (language, slug) => {
    const source = document(1, "bonjour", "こんにちは").replace("! format: 1", `! format: 1\n! episode: ${language}/${slug}`);
    expect(inspectEpisode("episode.txt", source).target).toEqual({ language, slug });
    expect(parseEpisode(`course/${language}/${slug}/episode.bd`, source, baseAssets)).toMatchObject({ language, slug });
    expect(() => parseEpisode(`course/${language}/${slug}-autre/episode.bd`, source, baseAssets)).toThrow(/episode\.bd:3 — L’identifiant déclaré/);
  }));
});
