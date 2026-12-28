import type { Episode, Language } from "@bdlearn/course-engine";

export type EpisodeSummary = Pick<Episode, "language" | "slug" | "number" | "title" | "description" | "cover">;
export type EpisodePage = { episode: Episode; equivalents: Language[]; previews: Record<string, string> };

export interface CourseReader {
  list(): Promise<EpisodeSummary[]>;
  find(language: string, slug: string): Promise<EpisodePage | undefined>;
}
