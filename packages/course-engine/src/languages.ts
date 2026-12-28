export const languages = {
  "zh-CN": { label: "Chinois simplifié", native: "简体中文", speech: "zh-CN", edge: "zh-CN-XiaoxiaoNeural", reading: "Pinyin" },
  "zh-TW": { label: "Chinois traditionnel · Taïwan", native: "繁體中文", speech: "zh-TW", edge: "zh-TW-HsiaoChenNeural", reading: "Pinyin" },
  ko: { label: "Coréen", native: "한국어", speech: "ko-KR", edge: "ko-KR-SunHiNeural", reading: "Romanisation" },
  th: { label: "Thaï", native: "ภาษาไทย", speech: "th-TH", edge: "th-TH-NiwatNeural", reading: "Romanisation" },
  ja: { label: "Japonais", native: "日本語", speech: "ja-JP", edge: "ja-JP-NanamiNeural", reading: "Romanisation" },
} as const;

export type Language = keyof typeof languages;

export function isLanguage(value: string | null | undefined): value is Language {
  return typeof value === "string" && Object.hasOwn(languages, value);
}

export const languageCodes = Object.keys(languages).filter(isLanguage);
