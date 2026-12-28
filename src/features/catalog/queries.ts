import { query } from "@solidjs/router";

export const getCatalogue = query(async () => {
  "use server";
  const { catalog } = await import("./server/repository");
  return catalog.list();
}, "catalogue");

export const getEpisode = query(async (language: string, slug: string) => {
  "use server";
  const { catalog } = await import("./server/repository");
  return (await catalog.find(language, slug)) ?? null;
}, "episode");
