import { A, useLocation, useNavigate } from "@solidjs/router";
import { createEffect, createMemo, For, onCleanup, Show, type JSX } from "solid-js";
import type { Episode, Language, SpokenText } from "@bdlearn/course-engine";
import { Button, ButtonLink } from "../../ui/components";
import { Header, Speaker } from "./Header";
import { readerPath, tabs, type Tab } from "./paths";
import { useSession } from "./session";
import "../catalog/catalogue.css";

export function ReadingRoom(props: { episode: Episode; tab: Tab; equivalents: Language[]; previews: Record<string, string> }) {
  const navigate = useNavigate();
  const location = useLocation();
  const target = () => new URLSearchParams(location.search).get("replique");
  const dialogues = createMemo(() => new Map(props.episode.panels.flatMap((panel) => panel.dialogues.map((entry) => [entry.id, entry]))));
  const tabButtons = new Map<Tab, HTMLButtonElement>();

  function selectTab(tab: Tab) {
    navigate(readerPath(props.episode, tab));
  }

  function tabKeys(event: KeyboardEvent, index: number) {
    const last = tabs.length - 1;
    let next: number;
    switch (event.key) {
      case "ArrowRight": next = (index + 1) % tabs.length; break;
      case "ArrowLeft": next = (index + last) % tabs.length; break;
      case "Home": next = 0; break;
      case "End": next = last; break;
      default: return;
    }
    event.preventDefault();
    const tab = tabs[next].id;
    selectTab(tab);
    tabButtons.get(tab)?.focus();
  }

  createEffect(() => {
    const id = target();
    if (props.tab !== "bd" || !id || !dialogues().has(id)) return;
    const frame = requestAnimationFrame(() => {
      const bubble = document.getElementById(`replique-${id}`);
      bubble?.focus({ preventScroll: true });
      bubble?.scrollIntoView({ block: "center" });
    });
    onCleanup(() => cancelAnimationFrame(frame));
  });

  return (
    <>
      <Header equivalents={props.equivalents} episode={props.episode} language={props.episode.language} tab={props.tab}>
        <div class="reader-heading frame">
          <h1><span>Épisode {props.episode.number}</span> {props.episode.title}</h1>
          <div class="tabs" role="tablist" aria-label="Contenu de l’épisode">
            <For each={tabs}>{(tab, index) => (
              <Button ref={(element) => { tabButtons.set(tab.id, element); }} class="tab"
                role="tab" id={`tab-${tab.id}`} aria-controls="lecture-contenu" aria-selected={props.tab === tab.id}
                tabIndex={props.tab === tab.id ? 0 : -1} onClick={() => selectTab(tab.id)} onKeyDown={(event) => tabKeys(event, index())}>
                {tab.label}
              </Button>
            )}</For>
          </div>
        </div>
      </Header>
      <main class="frame reading">
        <section id="lecture-contenu" role="tabpanel" aria-labelledby={`tab-${props.tab}`} tabIndex={0}>
          <Show when={props.tab === "bd"}>
            <div class="comic">
              <For each={props.episode.panels}>{(panel, index) => (
                <figure class="panel">
                  <img class="panel-image" src={props.previews[panel.image] ?? panel.image} alt={panel.alt} width="328" height="328" loading={index() === 0 ? "eager" : "lazy"} fetchpriority={index() === 0 ? "high" : "low"} />
                  <Show when={panel.dialogues.length}>
                    <figcaption class="dialogues">
                      <For each={panel.dialogues}>{(entry) => (
                        <Listen entry={entry} language={props.episode.language} kind="replique"
                          side={entry.side} highlighted={target() === entry.id} />
                      )}</For>
                    </figcaption>
                  </Show>
                </figure>
              )}</For>
            </div>
          </Show>
          <Show when={props.tab === "grammaire"}>
            <div class="study-sheet">
              <Show when={props.episode.grammar.length} fallback={<p class="empty">Aucune règle pour cet épisode.</p>}>
                <For each={props.episode.grammar}>{(rule) => (
                  <article class="rule">
                    <h2>{rule.title}</h2>
                    <p>{rule.explanation}</p>
                    <div class="rule-examples">
                      <For each={rule.references}>{(id) => (
                        <A class="rule-link" href={`${readerPath(props.episode)}?replique=${id}`}
                          aria-label={`Voir la réplique : ${dialogues().get(id)?.text}`}>
                          <span lang={props.episode.language}>{dialogues().get(id)?.text}</span>
                          <span aria-hidden="true">↗</span>
                        </A>
                      )}</For>
                    </div>
                  </article>
                )}</For>
              </Show>
            </div>
          </Show>
          <Show when={props.tab === "vocabulaire"}>
            <Show when={props.episode.vocabulary.length} fallback={<p class="empty">Aucun mot pour cet épisode.</p>}>
              <ul class="study-sheet word-list">
                <For each={props.episode.vocabulary}>{(entry) => (
                  <li><Listen entry={entry} language={props.episode.language} kind="mot" /></li>
                )}</For>
              </ul>
            </Show>
          </Show>
        </section>
      </main>
    </>
  );
}

function Listen(props: {
  entry: SpokenText;
  language: Language;
  kind: "replique" | "mot";
  side?: "gauche" | "droite";
  highlighted?: boolean;
}) {
  const session = useSession();
  const id = () => `${props.kind}-${props.entry.id}`;
  function hover(event: PointerEvent) {
    if (props.kind === "replique" && event.pointerType === "mouse") {
      session.audio.play(id(), props.entry, props.language, true);
    }
  }
  const lines = () => (
    <span class="listen-copy">
      <Show when={session.options.romanization}><span class="romanization">{props.entry.romanization}</span></Show>
      <span class="original" lang={props.language}>{props.entry.text}</span>
      <Show when={session.options.french}><span class="translation">{props.entry.french}</span></Show>
    </span>
  );

  const className = () => props.kind === "replique" ? `bubble ${props.side}` : "word";
  const active = () => session.audio.playing() === id() || Boolean(props.highlighted);

  return (
    <Show when={session.options.sound}
      fallback={<div id={id()} class={className()} classList={{ highlighted: active() }} tabIndex={-1}>{lines()}</div>}>
      <button type="button" id={id()} class={className()} classList={{ highlighted: active() }}
        onPointerEnter={hover} onClick={() => session.audio.play(id(), props.entry, props.language)}>
        {lines()}
        <span class="speaker"><Speaker /><span class="sr-only">Écouter</span></span>
      </button>
    </Show>
  );
}

export function NotFound(): JSX.Element {
  return (
    <>
      <Header />
      <main class="frame catalogue">
        <h1>Épisode introuvable</h1>
        <ButtonLink class="return-button" href="/">Retour à l’accueil</ButtonLink>
      </main>
    </>
  );
}
