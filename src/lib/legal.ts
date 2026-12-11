import * as Linking from "expo-linking";
import * as WebBrowser from "expo-web-browser";

import type { Language } from "@/i18n";

export type LegalDocument = "terms" | "privacy";

// Published from site/ by GitHub Pages (see docs/legal.md).
const BASE_URL = "https://stormforgeclick.github.io/gymapp/legal";

/** The public page of the terms of use or the privacy policy, in that language. */
export const legalUrl = (document: LegalDocument, language: Language) =>
  `${BASE_URL}/${document}-${language}.html`;

/**
 * Opens the page in the browser inside the app, or in the phone's browser when
 * that one can't open. Never fails: there is nothing else to offer.
 */
export async function openLegal(document: LegalDocument, language: Language): Promise<void> {
  const url = legalUrl(document, language);
  try {
    await WebBrowser.openBrowserAsync(url);
  } catch {
    await Linking.openURL(url).catch(() => {});
  }
}
