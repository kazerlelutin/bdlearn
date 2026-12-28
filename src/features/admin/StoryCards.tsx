import { A } from "@solidjs/router";
import { createMemo, For, Show } from "solid-js";
import { languages, type Language } from "@bdlearn/course-engine";
import { ConfirmDialog } from "../../ui/components";
import { readerPath } from "../reader/paths";
import { adminAction } from "./paths";
import type { AdminPage } from "./server/page";

type Episode = Extract<AdminPage, { kind: "dashboard" }>["episodes"][number];
type Story = { episode: Episode; languages: Language[] };

export function StoryCards(props: { episodes: Episode[]; revision: string; locked: boolean }) {
  const stories = createMemo(() => {
    const groups = new Map<string, Story>();
    for (const episode of props.episodes) {
      const story = groups.get(episode.slug);
      if (story) story.languages.push(episode.language);
      else groups.set(episode.slug, { episode, languages: [episode.language] });
    }
    return [...groups.values()];
  });

  return (
    <section class="admin-stories" aria-labelledby="stories-title">
      <h2 id="stories-title">Histoires</h2>
      <Show when={stories().length} fallback={<p>Aucune histoire dans le catalogue.</p>}>
        <div class="card-grid">
          <For each={stories()}>{(story) => (
            <StoryCard story={story} revision={props.revision} locked={props.locked} />
          )}</For>
        </div>
      </Show>
    </section>
  );
}

function StoryCard(props: { story: Story; revision: string; locked: boolean }) {
  const episode = () => props.story.episode;
  const heading = () => `story-title-${episode().slug}`;
  const form = () => `delete-story-${episode().slug}`;
  const languageLabels = () => props.story.languages.map((language) => languages[language].label).join(", ");

  return (
    <article class="cover-card story-card" aria-labelledby={heading()}>
      <img src={episode().cover} alt="" width="328" height="328" loading="lazy" />
      <div class="card-copy">
        <h3 id={heading()}><A href={readerPath(episode())}>{episode().title}</A></h3>
        <p>{languageLabels()}</p>
        <Show when={!props.locked}>
          <form id={form()} method="post" action={adminAction("delete-story")}>
            <input type="hidden" name="slug" value={episode().slug} />
            <input type="hidden" name="revision" value={props.revision} />
            <input type="hidden" name="confirm" value="yes" />
          </form>
          <div class="story-card-actions">
            <ConfirmDialog label="Supprimer" triggerLabel={`Supprimer ${episode().title}`} title={`Supprimer « ${episode().title} »`} form={form()}>
              Les langues concernées sont {languageLabels()}. Le catalogue sera sauvegardé avant la suppression.
            </ConfirmDialog>
          </div>
        </Show>
      </div>
    </article>
  );
}
