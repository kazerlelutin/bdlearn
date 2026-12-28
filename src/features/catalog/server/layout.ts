import { isLanguage } from "@bdlearn/course-engine";

export const slugPattern = /^[a-z0-9][a-z0-9-]{0,99}$/;
export const revisionPattern = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/;
const assetName = /^[\p{L}\p{N}][\p{L}\p{N}_. -]{0,149}$/u;

export const mediaTypes: Readonly<Record<string, string>> = {
  png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", webp: "image/webp", avif: "image/avif",
  mp3: "audio/mpeg", wav: "audio/wav", ogg: "audio/ogg", m4a: "audio/mp4",
};

export function mediaType(name: string) {
  const extension = name.slice(name.lastIndexOf(".") + 1);
  if (!assetName.test(name) || !name.includes(".") || !Object.hasOwn(mediaTypes, extension)) return;
  return mediaTypes[extension];
}

export function episodeKey(value: string) {
  const [language, slug, extra] = value.split("/");
  if (!isLanguage(language) || !slug || !slugPattern.test(slug) || extra !== undefined) return;
  return { language, slug };
}
