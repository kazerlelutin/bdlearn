import { isLanguage, type Language } from "./languages.ts";

export type SpokenText = {
  id: string;
  text: string;
  romanization: string;
  french: string;
  audio?: string;
};

export type Dialogue = SpokenText & { side: "gauche" | "droite" };
export type Panel = { id: string; image: string; alt: string; dialogues: Dialogue[] };
export type Rule = { id: string; title: string; explanation: string; references: string[] };

export type EpisodeIdentity = {
  language: Language;
  slug: string;
};

export type Episode = EpisodeIdentity & {
  number: number;
  title: string;
  description: string;
  cover: string;
  panels: Panel[];
  grammar: Rule[];
  vocabulary: SpokenText[];
};

export type AudioKind = "replique" | "mot";
type Line = { text: string; number: number };
type Fields = Map<string, Line>;

export function audioFilename(kind: AudioKind, id: string) {
  return `${kind}-${id}.mp3`;
}

export function parseEpisodeIdentity(key: string): EpisodeIdentity | undefined {
  const [language, slug, extra] = key.split("/");
  if (!isLanguage(language) || !slug || /^[a-z0-9][a-z0-9-]*/.exec(slug)?.[0] !== slug || extra !== undefined) return;
  return { language, slug };
}

function invalid(path: string, line: Line | undefined, message: string): never {
  throw new Error(`${path}:${line?.number ?? 1} — ${message}`);
}

export function parseEpisode(path: string, source: string, assets: ReadonlyMap<string, string>): Episode {
  const key = /^\/?course\/([^/]+\/[^/]+)\/episode\.bd$/.exec(path)?.[1];
  const identity = parseEpisodeIdentity(key ?? "");
  if (!identity) return invalid(path, undefined, "Emplacement attendu : course/<langue>/<episode>/episode.bd.");
  const { content } = parseDocument(path, source, (name) => assets.get(name), identity);
  return { ...identity, ...content };
}

export function inspectEpisode(path: string, source: string) {
  const { target, content } = parseDocument(path, source);
  return { target, ...content };
}

function parseDocument(path: string, source: string, lookup?: (name: string) => string | undefined, identity?: EpisodeIdentity) {
  const fail = (line: Line | undefined, message: string): never => invalid(path, line, message);

  function declaredIdentity(line: Line | undefined) {
    if (!line) return;
    const target = parseEpisodeIdentity(line.text);
    if (!target) return fail(line, "Identifiant attendu : <langue>/<identifiant>.");
    if (identity && (identity.language !== target.language || identity.slug !== target.slug)) {
      return fail(line, "L’identifiant déclaré ne correspond pas au dossier de l’épisode.");
    }
    return target;
  }

  const lines = source.replace(/^\uFEFF/, "").split(/\r?\n/)
    .map((text, index) => ({ text: text.trim(), number: index + 1 }))
    .filter(({ text }) => text && !text.startsWith("//"));
  let cursor = 0;
  const peek = (): Line | undefined => lines[cursor];
  const next = (): Line | undefined => lines[cursor++];

  function readFields(allowed: readonly string[], match: RegExp): Fields {
    const fields: Fields = new Map();
    for (let line = peek(); line && match.test(line.text); line = peek()) {
      next();
      const entry = match.exec(line.text);
      if (!entry || !allowed.includes(entry[1])) fail(line, "Champ inconnu.");
      const [, key, text] = entry!;
      if (fields.has(key)) fail(line, `Champ en double : ${key}.`);
      if (!text.trim()) fail(line, `Valeur manquante : ${key}.`);
      fields.set(key, { ...line, text: text.trim() });
    }
    return fields;
  }

  function required(fields: Fields, key: string, start: Line): Line {
    return fields.get(key) ?? fail(start, `Champ obligatoire : ${key}.`);
  }

  function asset(line: Line, kind: "image" | "audio"): string {
    const extension = kind === "image" ? /\.(png|jpe?g|webp|avif)$/ : /\.(mp3|wav|ogg|m4a)$/;
    if (!/^[\p{L}\p{N}][\p{L}\p{N}_. -]*$/u.test(line.text) || !extension.test(line.text)) {
      fail(line, `Nom de fichier ${kind} invalide : ${line.text}.`);
    }
    return lookup ? lookup(line.text) ?? fail(line, `Fichier introuvable : ${line.text}.`) : line.text;
  }

  function readBlock(start: Line, kind: "replique" | "regle" | "mot", ids: Set<string>, allowed: readonly string[]) {
    const marker = /^:: (replique|regle|mot) ([a-z0-9][a-z0-9-]*)$/.exec(start.text);
    if (!marker || marker[1] !== kind) return fail(start, `Bloc attendu : :: ${kind} <id>.`);
    const id = marker[2];
    if (ids.has(id)) fail(start, `Identifiant en double : ${id}.`);
    ids.add(id);
    const fields = readFields(allowed, /^([^:\s]+):\s*(.*)$/);
    const end = next();
    if (end?.text !== ":: fin") fail(end ?? start, "Fin de bloc attendue : :: fin.");
    return { id, fields };
  }

  function spoken(kind: AudioKind, id: string, fields: Fields, start: Line): SpokenText {
    const explicitAudio = fields.get("audio");
    return {
      id,
      text: required(fields, "texte", start).text,
      romanization: required(fields, "romanisation", start).text,
      french: required(fields, "fr", start).text,
      audio: explicitAudio ? asset(explicitAudio, "audio") : lookup?.(audioFilename(kind, id)),
    };
  }

  const heading = next();
  if (!heading?.text.startsWith("# ") || heading.text.length < 3) {
    return fail(heading, "Titre attendu : # Titre.");
  }
  const metadata = readFields(["format", "numero", "cover", "episode"], /^!\s*([^:\s]+):\s*(.*)$/);
  const target = declaredIdentity(metadata.get("episode"));
  const format = required(metadata, "format", heading);
  if (format.text !== "1") fail(format, "Format attendu : 1.");
  const numberLine = required(metadata, "numero", heading);
  const number = Number(numberLine.text);
  if (!/^\d+$/.test(numberLine.text) || !Number.isSafeInteger(number) || number < 1) {
    fail(numberLine, "Le numéro doit être un entier positif.");
  }
  const cover = asset(required(metadata, "cover", heading), "image");
  const description: string[] = [];
  while (peek() && !/^(?:#|!|\[|::)/.test(peek()!.text)) description.push(next()!.text);
  if (!description.length) fail(peek() ?? heading, "Description obligatoire.");

  const panels: Panel[] = [];
  const grammar: Rule[] = [];
  const vocabulary: SpokenText[] = [];
  const panelIds = new Set<string>();
  const dialogueIds = new Set<string>();
  const ruleIds = new Set<string>();
  const wordIds = new Set<string>();
  const sections = new Set<string>();
  const referenceLines: Line[] = [];
  const spokenFields = ["texte", "romanisation", "fr", "audio"];

  for (let section = next(); section; section = next()) {
    if (!["## bd", "## grammaire", "## vocabulaire"].includes(section.text)) {
      fail(section, "Section attendue : ## bd, ## grammaire ou ## vocabulaire.");
    }
    if (sections.has(section.text)) fail(section, "Section en double.");
    sections.add(section.text);

    while (peek() && !peek()!.text.startsWith("## ")) {
      const start = next()!;
      if (section.text === "## bd") {
        const marker = /^\[(\d+)\]$/.exec(start.text);
        if (!marker) return fail(start, "Case attendue : [01].");
        const id = marker[1];
        if (panelIds.has(id)) fail(start, `Case en double : ${id}.`);
        panelIds.add(id);
        const fields = readFields(["image", "alt"], /^([^:\s]+):\s*(.*)$/);
        const image = asset(required(fields, "image", start), "image");
        const alt = required(fields, "alt", start).text;
        const dialogues: Dialogue[] = [];

        while (peek()?.text.startsWith("::")) {
          const line = next()!;
          const { id, fields } = readBlock(line, "replique", dialogueIds, [...spokenFields, "alignement"]);
          const alignment = fields.get("alignement");
          const side = alignment?.text ?? "gauche";
          if (side !== "gauche" && side !== "droite") {
            return fail(alignment, "Alignement attendu : gauche ou droite.");
          }
          dialogues.push({ ...spoken("replique", id, fields, line), side });
        }
        panels.push({ id, image, alt, dialogues });
      } else if (section.text === "## grammaire") {
        const { id, fields } = readBlock(start, "regle", ruleIds, ["titre", "explication", "repliques"]);
        const links = required(fields, "repliques", start);
        referenceLines.push(links);
        grammar.push({
          id,
          title: required(fields, "titre", start).text,
          explanation: required(fields, "explication", start).text,
          references: links.text.split(/\s+/).map((reference) => reference.slice(1)),
        });
      } else {
        const { id, fields } = readBlock(start, "mot", wordIds, spokenFields);
        vocabulary.push(spoken("mot", id, fields, start));
      }
    }
  }

  if (!panels.length) fail(heading, "La BD doit contenir au moins une case.");
  for (const links of referenceLines) {
    for (const link of links.text.split(/\s+/)) {
      if (!link.startsWith("@") || !dialogueIds.has(link.slice(1))) {
        fail(links, `Réplique introuvable : ${link}.`);
      }
    }
  }

  return {
    target,
    content: { number, title: heading.text.slice(2), description: description.join(" "), cover, panels, grammar, vocabulary },
  };
}
