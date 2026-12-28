import { A, useLocation } from "@solidjs/router";
import { createEffect, createMemo, For, Show } from "solid-js";
import { isLanguage, languages } from "@bdlearn/course-engine";
import { Header } from "../reader/Header";
import { readerPath } from "../reader/paths";
import { useSession } from "../reader/session";
import type { EpisodeSummary } from "./ports";
import "./catalogue.css";

export function Catalogue(props: { episodes: EpisodeSummary[] }) {
  const session = useSession();
  const location = useLocation();
  const filter = createMemo(() => {
    const value = new URLSearchParams(location.search).get("lang");
    return isLanguage(value) ? value : undefined;
  });
  const visible = createMemo(() => props.episodes.filter((episode) => !filter() || episode.language === filter()));
  createEffect(() => session.setHomeLanguage(filter()));

  return (
    <>
      <Header language={filter()} />
      <main class="frame catalogue">
        <h1>Épisodes</h1>
        <Show when={filter()}>{(language) => <p class="language-caption">{languages[language()].label}</p>}</Show>
        <Show when={visible().length} fallback={<p class="empty">{filter() ? "Aucun épisode disponible dans cette langue." : "Aucun épisode disponible."}</p>}>
          <div class="card-grid">
            <For each={visible()}>{(episode, index) => (
              <A class="cover-card episode-card" href={readerPath(episode)}>
                <img src={episode.cover} alt="" width="328" height="328" loading={index() === 0 ? "eager" : "lazy"} fetchpriority={index() === 0 ? "high" : "low"} />
                <div class="card-copy">
                  <p class="card-language">{languages[episode.language].label}</p>
                  <h2>{episode.title}</h2>
                  <p>{episode.description}</p>
                </div>
              </A>
            )}</For>
          </div>
        </Show>
      </main>
    </>
  );
}
