import * as Localization from "expo-localization";
import i18n from "i18next";
import { initReactI18next } from "react-i18next";

import en from "./locales/en.json";
import vi from "./locales/vi.json";

const deviceLanguage =
  Localization.getLocales()[0]?.languageCode ?? "en";

i18n
  .use(initReactI18next)
  .init({
    lng: deviceLanguage,     // auto-detect
    fallbackLng: "en",
    resources: {
      en: { translation: en },
      vi: { translation: vi },
    },
    interpolation: { escapeValue: false },
  });

export default i18n;
