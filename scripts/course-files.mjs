import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseEpisode } from "@bdlearn/course-engine";

const courseFolder = fileURLToPath(new URL("../course/", import.meta.url));

export async function* readEpisodes(root = courseFolder) {
  for (const language of await readdir(root, { withFileTypes: true })) {
    if (!language.isDirectory()) continue;
    const languageFolder = join(root, language.name);
    for (const entry of await readdir(languageFolder, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      const folder = join(languageFolder, entry.name);
      const files = await readdir(folder, { withFileTypes: true });
      const assets = new Map(files.filter((file) => file.isFile()).map(({ name }) => [name, name]));
      if (!assets.has("episode.bd")) continue;
      const path = `course/${language.name}/${entry.name}/episode.bd`;
      const source = await readFile(join(folder, "episode.bd"), "utf8");
      yield { folder, episode: parseEpisode(path, source, assets) };
    }
  }
}
