// tinyasr model catalog and language names, taken from the official tinyasr web demo
// (https://github.com/dkaraush/tinyasr, Apache-2.0). Keep in sync with tinyasr version 10.

export interface TinyAsrModelInfo {
  file: string;
  name: string;
  langs: string[];
  /** Approximate gzipped download size in MB. */
  mb: number;
}

export const TINYASR_MODELS: TinyAsrModelInfo[] = [
  {
    file: "en-ru-uk.tzf",
    name: "English, Russian, Ukrainian",
    langs: [
      "en",
      "ru",
      "uk"
    ],
    mb: 33.4
  },
  {
    file: "en-es-it-pt.tzf",
    name: "Spanish, Italian, Portuguese",
    langs: [
      "es",
      "it",
      "pt"
    ],
    mb: 32.2
  },
  {
    file: "uz.tzf",
    name: "Uzbek",
    langs: [
      "uz-Latn",
      "uz-Latin-Russian",
      "uz-Cyrl"
    ],
    mb: 34.2
  },
  {
    file: "fa.tzf",
    name: "Persian",
    langs: [
      "fa"
    ],
    mb: 35.8
  },
  {
    file: "en-km.tzf",
    name: "Khmer",
    langs: [
      "km"
    ],
    mb: 30.1
  },
  {
    file: "ar.tzf",
    name: "Arabic (standard + 11 dialects)",
    langs: [
      "ar",
      "ar-EG",
      "ar-Levantine",
      "ar-Gulf",
      "ar-IQ",
      "ar-MA",
      "ar-DZ",
      "ar-TN",
      "ar-LY",
      "ar-SD",
      "ar-YE",
      "ar-MR"
    ],
    mb: 31.3
  },
  {
    file: "id-ms.tzf",
    name: "Indonesian, Malay",
    langs: [
      "id",
      "ms"
    ],
    mb: 31.3
  },
  {
    file: "fr-de.tzf",
    name: "French, German",
    langs: [
      "fr",
      "de"
    ],
    mb: 32.3
  },
  {
    file: "zh.tzf",
    name: "Chinese (Simplified, Traditional)",
    langs: [
      "zh-Hans",
      "zh-Hant"
    ],
    mb: 37.2
  },
  {
    file: "tr-az.tzf",
    name: "Turkish, Azerbaijani",
    langs: [
      "tr",
      "az"
    ],
    mb: 31.3
  },
  {
    file: "hi-mr-ur.tzf",
    name: "Hindi, Marathi, Urdu",
    langs: [
      "hi",
      "hi-Deva",
      "mr",
      "mr-Deva",
      "ur"
    ],
    mb: 31.8
  },
  {
    file: "pl-cs-sk.tzf",
    name: "Polish, Czech, Slovak",
    langs: [
      "pl",
      "cs",
      "sk"
    ],
    mb: 31.8
  },
  {
    file: "bg-sr-hr-bs-sl-mk.tzf",
    name: "Bulgarian, Serbian, Croatian, Bosnian, Slovenian, Macedonian",
    langs: [
      "bg",
      "sr",
      "sr_latn",
      "hr",
      "bs",
      "sl",
      "mk"
    ],
    mb: 35.8
  },
  {
    file: "ko.tzf",
    name: "Korean",
    langs: [
      "ko"
    ],
    mb: 36
  },
  {
    file: "vi.tzf",
    name: "Vietnamese",
    langs: [
      "vi"
    ],
    mb: 35.1
  },
  {
    file: "nl-sv-no-da-is-af.tzf",
    name: "Dutch, Swedish, Norwegian, Danish, Icelandic, Afrikaans",
    langs: [
      "nl",
      "sv",
      "no-Bokmål",
      "no-Nynorsk",
      "da",
      "is",
      "af"
    ],
    mb: 36.5
  },
  {
    file: "ja.tzf",
    name: "Japanese (Standard, Hiragana, Katakana)",
    langs: [
      "ja",
      "ja-Hira",
      "ja-Kana"
    ],
    mb: 37
  },
  {
    file: "he.tzf",
    name: "Hebrew",
    langs: [
      "he"
    ],
    mb: 36.1
  },
  {
    file: "kk-ky.tzf",
    name: "Kazakh, Kyrgyz",
    langs: [
      "kk",
      "ky"
    ],
    mb: 36
  },
  {
    file: "th-lo.tzf",
    name: "Thai, Lao",
    langs: [
      "th",
      "lo"
    ],
    mb: 35.1
  },
  {
    file: "my.tzf",
    name: "Burmese",
    langs: [
      "my"
    ],
    mb: 34.2
  },
  {
    file: "gu-bn-pa-si-or-as.tzf",
    name: "Gujarati, Bengali, Punjabi, Sinhala, Odia, Assamese",
    langs: [
      "gu",
      "bn",
      "pa",
      "si",
      "or",
      "as"
    ],
    mb: 36.5
  },
  {
    file: "ta-te-kn-ml.tzf",
    name: "Tamil, Telugu, Kannada, Malayalam",
    langs: [
      "ta",
      "te",
      "kn",
      "ml"
    ],
    mb: 37
  },
  {
    file: "hu-fi-et.tzf",
    name: "Hungarian, Finnish, Estonian",
    langs: [
      "hu",
      "fi",
      "et"
    ],
    mb: 36.2
  },
  {
    file: "ro-sq.tzf",
    name: "Romanian, Albanian",
    langs: [
      "ro",
      "sq"
    ],
    mb: 35.1
  },
  {
    file: "el.tzf",
    name: "Greek",
    langs: [
      "el"
    ],
    mb: 34.2
  },
  {
    file: "ka-hy.tzf",
    name: "Georgian, Armenian",
    langs: [
      "ka",
      "hy"
    ],
    mb: 35.1
  },
  {
    file: "yue.tzf",
    name: "Cantonese",
    langs: [
      "yue"
    ],
    mb: 37.9
  },
  {
    file: "lt-lv.tzf",
    name: "Lithuanian, Latvian",
    langs: [
      "lt",
      "lv"
    ],
    mb: 35.1
  },
  {
    file: "ku.tzf",
    name: "Kurdish (Kurmanji, Sorani)",
    langs: [
      "ku-Kurmanji",
      "ku-Sorani"
    ],
    mb: 35.1
  },
  {
    file: "tt-ba.tzf",
    name: "Tatar, Bashkir",
    langs: [
      "tt",
      "ba"
    ],
    mb: 36
  },
  {
    file: "mn.tzf",
    name: "Mongolian",
    langs: [
      "mn"
    ],
    mb: 35
  },
  {
    file: "tg.tzf",
    name: "Tajik",
    langs: [
      "tg"
    ],
    mb: 35
  },
  {
    file: "tk.tzf",
    name: "Turkmen",
    langs: [
      "tk"
    ],
    mb: 35
  },
  {
    file: "am.tzf",
    name: "Amharic",
    langs: [
      "am"
    ],
    mb: 35
  },
  {
    file: "be.tzf",
    name: "Belarusian",
    langs: [
      "be"
    ],
    mb: 35.1
  },
  {
    file: "bn.tzf",
    name: "Bengali",
    langs: [
      "bn"
    ],
    mb: 34.2
  }
];

export const TINYASR_MODEL_OF: Record<string, number> = {
  "en": 0,
  "ru": 0,
  "uk": 0,
  "es": 1,
  "it": 1,
  "pt": 1,
  "uz": 2,
  "fa": 3,
  "km": 4,
  "id": 6,
  "ms": 6,
  "fr": 7,
  "de": 7,
  "zh": 8,
  "tr": 9,
  "az": 9,
  "hi": 10,
  "mr": 10,
  "ur": 10,
  "pl": 11,
  "cs": 11,
  "sk": 11,
  "bg": 12,
  "sr": 12,
  "hr": 12,
  "bs": 12,
  "sl": 12,
  "mk": 12,
  "ko": 13,
  "vi": 14,
  "nl": 15,
  "sv": 15,
  "no": 15,
  "nn": 15,
  "da": 15,
  "is": 15,
  "af": 15,
  "ja": 16,
  "he": 17,
  "kk": 18,
  "ky": 18,
  "gu": 21,
  "bn": 21,
  "pa": 21,
  "si": 21,
  "or": 21,
  "as": 21,
  "ta": 22,
  "te": 22,
  "kn": 22,
  "ml": 22,
  "hu": 23,
  "fi": 23,
  "et": 23,
  "ro": 24,
  "sq": 24,
  "el": 25,
  "ka": 26,
  "hy": 26,
  "lt": 28,
  "lv": 28,
  "kmr": 29,
  "ckb": 29,
  "ku": 29,
  "tt": 30,
  "ba": 30,
  "mn": 31,
  "tg": 32,
  "tk": 33
};

export const TINYASR_LANGUAGE_NAMES: Record<string, string> = {
  "en": "English",
  "ru": "Русский",
  "uk": "Українська",
  "es": "Español",
  "it": "Italiano",
  "pt": "Português",
  "uz": "Oʻzbekcha",
  "fa": "فارسی",
  "km": "ខ្មែរ",
  "ar": "العربية",
  "id": "Bahasa Indonesia",
  "ms": "Bahasa Melayu",
  "fr": "Français",
  "de": "Deutsch",
  "zh": "中文",
  "tr": "Türkçe",
  "az": "Azərbaycan dili",
  "hi": "हिन्दी",
  "mr": "मराठी",
  "ur": "اردو",
  "pl": "Polski",
  "cs": "Čeština",
  "sk": "Slovenčina",
  "bg": "Български",
  "sr": "Српски",
  "sr_latn": "Srpski (Latinica)",
  "hr": "Hrvatski",
  "bs": "Bosanski",
  "sl": "Slovenščina",
  "mk": "Македонски",
  "gu": "ગુજરાતી",
  "bn": "বাংলা",
  "pa": "ਪੰਜਾਬੀ",
  "si": "සිංහල",
  "or": "ଓଡ଼ିଆ",
  "as": "অসমীয়া",
  "ta": "தமிழ்",
  "te": "తెలుగు",
  "kn": "ಕನ್ನಡ",
  "ml": "മലയാളം",
  "hu": "Magyar",
  "fi": "Suomi",
  "et": "Eesti",
  "ro": "Română",
  "sq": "Shqip",
  "el": "Ελληνικά",
  "ka": "ქართული",
  "hy": "Հայերեն",
  "yue": "廣東話",
  "lt": "Lietuvių",
  "lv": "Latviešu",
  "ku": "Kurdî",
  "kmr": "Kurmancî",
  "ckb": "کوردیی ناوەندی",
  "tt": "Татарча",
  "ba": "Башҡортса",
  "mn": "Монгол",
  "tg": "Тоҷикӣ",
  "tk": "Türkmençe",
  "am": "አማርኛ",
  "be": "Беларуская"
};
