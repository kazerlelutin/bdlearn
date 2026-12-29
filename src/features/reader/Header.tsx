import { A, useLocation } from "@solidjs/router";
import { createEffect, createSignal, For, on, onCleanup, onMount, Show, type ParentProps } from "solid-js";
import { languageCodes, languages, type Episode, type Language } from "@bdlearn/course-engine";
import { Button, ButtonLink } from "../../ui/components";
import { homePath, readerPath, type Tab } from "./paths";
import { useSession } from "./session";
import "./reader.css";

export function Speaker() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <path d="M4 10v4h4l4 4V6l-4 4H4m11 0a3 3 0 0 1 0 4m2.5-6.5a6.5 6.5 0 0 1 0 9" />
    </svg>
  );
}

export function Header(props: ParentProps<{ episode?: Episode; equivalents?: Language[]; language?: Language; tab?: Tab }>) {
  const session = useSession();
  const location = useLocation();
  const [languagesOpen, setLanguagesOpen] = createSignal(false);
  let languagesWrap!: HTMLDivElement;
  let languagesButton!: HTMLButtonElement;

  function closeOutside(event: PointerEvent) {
    if (languagesOpen() && !languagesWrap.contains(event.target as Node)) setLanguagesOpen(false);
  }

  function escape(event: KeyboardEvent) {
    if (event.key !== "Escape" || !languagesOpen()) return;
    setLanguagesOpen(false);
    languagesButton.focus();
  }

  onMount(() => {
    document.addEventListener("pointerdown", closeOutside);
    document.addEventListener("keydown", escape);
    onCleanup(() => {
      document.removeEventListener("pointerdown", closeOutside);
      document.removeEventListener("keydown", escape);
    });
  });
  createEffect(on(() => `${location.pathname}${location.search}`, () => setLanguagesOpen(false), { defer: true }));

  function languagePath(language: Language) {
    return props.episode && props.equivalents?.includes(language)
      ? readerPath({ language, slug: props.episode.slug }, props.tab)
      : homePath(language);
  }

  return (
    <header class="site-header" classList={{ "reader-header": Boolean(props.episode) }}>
      <div class="topbar frame">
        <ButtonLink class="home-button" href={session.home()} aria-label="Retour à l’accueil">
          <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" aria-hidden="true">
            <path d="M3 5h14M3 10h14M3 15h14" />
          </svg>
        </ButtonLink>
        <div class="reading-options" role="group" aria-label="Options de lecture">
          <label>
            <input type="checkbox" checked={session.options.romanization} onChange={() => session.toggle("romanization")} />
            {props.language ? languages[props.language].reading : "Romanisation"}
          </label>
          <label>
            <input type="checkbox" checked={session.options.sound} onChange={() => session.toggle("sound")} /> Son
          </label>
          <label>
            <input type="checkbox" aria-label="Traduction française" checked={session.options.french} onChange={() => session.toggle("french")} />
            Traduction
          </label>
        </div>
        <div class="language-dropdown" ref={languagesWrap}>
          <Button ref={languagesButton} class="language-button" aria-expanded={languagesOpen()}
            aria-controls={languagesOpen() ? "language-links" : undefined} onClick={() => setLanguagesOpen(!languagesOpen())}>
            <span>{props.language ? languages[props.language].label : "Toutes les langues"}</span>
          </Button>
          <Show when={languagesOpen()}>
            <nav class="popover languages-popup" id="language-links" aria-label="Langues">
              <A href={homePath()} classList={{ selected: !props.language }} aria-current={!props.language ? "page" : "false"}
                onClick={() => setLanguagesOpen(false)}>Toutes les langues</A>
              <For each={languageCodes}>{(language) => (
                <A href={languagePath(language)} classList={{ selected: language === props.language }}
                  aria-current={language === props.language ? "page" : "false"} onClick={() => setLanguagesOpen(false)}>
                  <span>{languages[language].label}</span>
                  <span lang={language}>{languages[language].native}</span>
                </A>
              )}</For>
            </nav>
          </Show>
        </div>
      </div>
      {props.children}
    </header>
  );
}
