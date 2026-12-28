import { useLocation } from "@solidjs/router";
import { createContext, createEffect, createSignal, on, onCleanup, onMount, useContext, type ParentProps } from "solid-js";
import { createStore } from "solid-js/store";
import { isLanguage, type Language } from "@bdlearn/course-engine";
import { ReadingNotice } from "../../ui/components";
import { createAudioPlayer, type AudioPlayer } from "./audio";
import { homePath } from "./paths";

type Options = { romanization: boolean; sound: boolean; french: boolean };
const defaults: Options = { romanization: false, sound: true, french: false };
const optionsKey = "bdlearn.options";
const catalogueKey = "bdlearn.catalogue-language";

function loadOptions(): Options {
  try {
    const saved = JSON.parse(localStorage.getItem(optionsKey) ?? "{}") as Partial<Options> | null;
    return {
      romanization: typeof saved?.romanization === "boolean" ? saved.romanization : defaults.romanization,
      sound: typeof saved?.sound === "boolean" ? saved.sound : defaults.sound,
      french: typeof saved?.french === "boolean" ? saved.french : defaults.french,
    };
  } catch {
    return defaults;
  }
}

function loadCatalogueLanguage(): Language | undefined {
  try {
    const saved = sessionStorage.getItem(catalogueKey);
    return isLanguage(saved) ? saved : undefined;
  } catch {
    return undefined;
  }
}

const Session = createContext<{
  options: Options;
  toggle: (key: keyof Options) => void;
  audio: AudioPlayer;
  home: () => string;
  setHomeLanguage: (language?: Language) => void;
}>();

export function useSession() {
  const session = useContext(Session);
  if (!session) throw new Error("Session de lecture indisponible.");
  return session;
}

export function ReadingSession(props: ParentProps) {
  const location = useLocation();
  const [options, setOptions] = createStore({ ...defaults });
  const audio = createAudioPlayer(() => options.sound);
  const [homeLanguage, setHomeFilter] = createSignal<Language>();
  onMount(() => {
    setOptions(loadOptions());
    setHomeFilter(loadCatalogueLanguage());
  });

  function setHomeLanguage(language?: Language) {
    setHomeFilter(language);
    try {
      if (language) sessionStorage.setItem(catalogueKey, language);
      else sessionStorage.removeItem(catalogueKey);
    } catch {
      // The current reading session remains usable when storage is disabled.
    }
  }

  function toggle(key: keyof Options) {
    setOptions(key, (value) => !value);
    if (!options.sound) audio.stop();
    try {
      localStorage.setItem(optionsKey, JSON.stringify(options));
    } catch {
      // The current reading session remains usable when storage is disabled.
    }
  }

  createEffect(on(() => `${location.pathname}${location.search}`, audio.stop, { defer: true }));
  onCleanup(audio.stop);

  return (
    <Session.Provider value={{ options, toggle, audio, home: () => homePath(homeLanguage()), setHomeLanguage }}>
      {props.children}
      <ReadingNotice>{audio.notice()}</ReadingNotice>
    </Session.Provider>
  );
}
