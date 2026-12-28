import type { Episode, Language } from "@bdlearn/course-engine";

export const tabs = [
  { id: "bd", label: "BD" },
  { id: "grammaire", label: "Grammaire" },
  { id: "vocabulaire", label: "Vocabulaire" },
] as const;
export type Tab = typeof tabs[number]["id"];
export function homePath(language?: Language) {
  return language ? `/?lang=${language}` : "/";
}

export function readerPath(episode: Pick<Episode, "language" | "slug">, tab: Tab = "bd") {
  return `/bd/${episode.language}/${episode.slug}${tab === "bd" ? "" : `/${tab}`}`;
}
