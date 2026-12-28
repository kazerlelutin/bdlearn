import { readEpisodes } from "./course-files.mjs";

try {
  let total = 0;
  for await (const _ of readEpisodes()) total += 1;
  console.log(`${total} épisode(s) validé(s).`);
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
