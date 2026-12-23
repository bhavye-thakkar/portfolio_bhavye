import { watch } from "vue";
import { locale } from "../store";
import { onMounted } from "vue";
import { LOCALES } from "../constants";

import type { Locale } from "../types";

export const useTranslations = () => {
  onMounted(() => {
    const stored = window.localStorage.getItem("portfolio-locale");
    locale.value = stored && stored in LOCALES ? (stored as Locale) : "en";
  });

  watch(locale, () => {
    if (!locale.value) return;
    window.localStorage.setItem("portfolio-locale", locale.value);
  });
};
