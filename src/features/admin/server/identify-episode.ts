import type { Episode, inspectEpisode, SpokenText } from "@bdlearn/course-engine";
import { UserError } from "./archives";

type EpisodeDocument = ReturnType<typeof inspectEpisode>;
type Candidate = { episode: Episode; dialogues: number; words: number; sameTitle: boolean; sameNumber: boolean };

function signatures(episode: Pick<Episode, "panels" | "vocabulary">) {
  const key = ({ id, text }: SpokenText) => `${id}:${text.normalize("NFC")}`;
  return {
    dialogues: new Set(episode.panels.flatMap((panel) => panel.dialogues.map(key))),
    words: new Set(episode.vocabulary.map(key)),
  };
}

function overlap(document: Set<string>, stored: Set<string>) {
  return [...document].filter((entry) => stored.has(entry)).length;
}

function compare(left: Candidate, right: Candidate) {
  return right.dialogues - left.dialogues || right.words - left.words
    || Number(right.sameTitle) - Number(left.sameTitle) || Number(right.sameNumber) - Number(left.sameNumber);
}

export function identifyEpisode(document: EpisodeDocument, episodes: readonly Episode[]) {
  if (!episodes.length) throw new UserError("Importez un ZIP pour ajouter le premier épisode avec ses médias.");
  const target = document.target;
  if (target) {
    const episode = episodes.find((item) => item.language === target.language && item.slug === target.slug);
    if (!episode) throw new UserError(`L’épisode ${target.language}/${target.slug} n’existe pas. Importez un ZIP avec ses médias pour l’ajouter.`);
    return episode;
  }

  const normalizeTitle = (title: string) => title.normalize("NFC").toLocaleLowerCase("fr");
  const title = normalizeTitle(document.title);
  const source = signatures(document);
  const matches: Candidate[] = [];
  for (const episode of episodes) {
    const sameTitle = normalizeTitle(episode.title) === title;
    const sameNumber = episode.number === document.number;
    if (!sameTitle && !sameNumber) continue;

    const stored = signatures(episode);
    const dialogues = overlap(source.dialogues, stored.dialogues);
    const words = overlap(source.words, stored.words);
    const identifiable = source.dialogues.size ? dialogues > 0 : source.words.size ? words > 0 : sameTitle && sameNumber;
    if (identifiable) matches.push({ episode, dialogues, words, sameTitle, sameNumber });
  }

  const [best, next] = matches.sort(compare);
  if (!best || (next && compare(best, next) === 0)) {
    throw new UserError("Épisode impossible à identifier. Ajoutez la ligne « ! episode: <langue>/<identifiant> » au fichier ou envoyez un ZIP.");
  }
  return best.episode;
}
