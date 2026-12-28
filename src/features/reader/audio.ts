import { createSignal } from "solid-js";
import type { SpokenText } from "@bdlearn/course-engine";
import { type Language, languages } from "@bdlearn/course-engine";

export function createAudioPlayer(enabled: () => boolean) {
  const [playing, setPlaying] = createSignal<string>();
  const [notice, setNotice] = createSignal("");
  let media: HTMLAudioElement | undefined;
  let utterance: SpeechSynthesisUtterance | undefined;
  let attempt = 0;
  function stop() {
    attempt += 1;
    media?.pause();
    media = undefined;
    if (utterance) window.speechSynthesis.cancel();
    utterance = undefined;
    setPlaying(undefined);
    setNotice("");
  }

  function play(key: string, entry: SpokenText, language: Language, hover = false) {
    if (!enabled() || (hover && playing() === key)) return;
    stop();
    const current = attempt;
    setPlaying(key);

    function finish(message = "") {
      if (current !== attempt) return;
      media = undefined;
      utterance = undefined;
      setPlaying(undefined);
      if (!hover) setNotice(message);
    }

    function speak() {
      if (current !== attempt) return;
      const synthesis = window.speechSynthesis;
      if (!synthesis || typeof window.SpeechSynthesisUtterance !== "function") {
        finish("Voix indisponible sur cet appareil.");
        return;
      }

      const locale = languages[language].speech;
      utterance = new SpeechSynthesisUtterance(entry.text);
      utterance.lang = locale;
      const voices = synthesis.getVoices();
      const nearbyLocales = language === "zh-CN" ? ["zh-hans", "zh-hans-cn", "cmn-cn"]
        : language === "zh-TW" ? ["zh-hant", "zh-hant-tw", "cmn-tw"] : [language];
      const voice = voices.find((candidate) => candidate.lang.toLowerCase() === locale.toLowerCase())
        ?? voices.find((candidate) => nearbyLocales.includes(candidate.lang.toLowerCase()));
      if (voice) utterance.voice = voice;
      utterance.onend = () => finish();
      utterance.onerror = (error) => finish(error.error === "not-allowed"
        ? "Active la réplique pour lancer la voix."
        : "Voix indisponible sur cet appareil.");
      try {
        synthesis.speak(utterance);
      } catch {
        finish("Voix indisponible sur cet appareil.");
      }
    }

    if (!entry.audio) {
      speak();
      return;
    }

    const player = new Audio(entry.audio);
    media = player;
    let fallingBack = false;
    function fallback() {
      if (current !== attempt || fallingBack) return;
      fallingBack = true;
      player.pause();
      media = undefined;
      speak();
    }

    player.onended = () => finish();
    player.onerror = fallback;
    void player.play().catch((error: unknown) => {
      if (error instanceof DOMException && error.name === "NotAllowedError") {
        finish("Active la réplique pour lancer la voix.");
      } else {
        fallback();
      }
    });
  }

  return { play, stop, playing, notice };
}

export type AudioPlayer = ReturnType<typeof createAudioPlayer>;
