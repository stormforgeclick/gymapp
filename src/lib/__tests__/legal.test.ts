import * as Linking from "expo-linking";
import * as WebBrowser from "expo-web-browser";

import { legalUrl, openLegal } from "../legal";

jest.mock("expo-web-browser", () => ({ openBrowserAsync: jest.fn() }));
jest.mock("expo-linking", () => ({ openURL: jest.fn() }));

const openBrowserAsync = WebBrowser.openBrowserAsync as jest.Mock;
const openURL = Linking.openURL as jest.Mock;

beforeEach(() => {
  openBrowserAsync.mockReset();
  openURL.mockReset();
});

describe("legalUrl", () => {
  it.each([
    ["terms", "es", "https://stormforgeclick.github.io/gymapp/legal/terms-es.html"],
    ["terms", "en", "https://stormforgeclick.github.io/gymapp/legal/terms-en.html"],
    ["privacy", "es", "https://stormforgeclick.github.io/gymapp/legal/privacy-es.html"],
    ["privacy", "en", "https://stormforgeclick.github.io/gymapp/legal/privacy-en.html"],
  ] as const)("the %s page in %s", (document, language, url) => {
    expect(legalUrl(document, language)).toBe(url);
  });
});

describe("openLegal", () => {
  it("opens the page in the in-app browser", async () => {
    openBrowserAsync.mockResolvedValue({ type: "opened" });

    await openLegal("privacy", "en");

    expect(openBrowserAsync).toHaveBeenCalledWith(
      "https://stormforgeclick.github.io/gymapp/legal/privacy-en.html"
    );
    expect(openURL).not.toHaveBeenCalled();
  });

  it("falls back to the phone's browser when the in-app one can't open", async () => {
    openBrowserAsync.mockRejectedValue(new Error("no browser"));
    openURL.mockResolvedValue(true);

    await openLegal("terms", "es");

    expect(openURL).toHaveBeenCalledWith("https://stormforgeclick.github.io/gymapp/legal/terms-es.html");
  });

  it("never fails when no browser can open it", async () => {
    openBrowserAsync.mockRejectedValue(new Error("no browser"));
    openURL.mockRejectedValue(new Error("nothing handles it"));

    await expect(openLegal("terms", "es")).resolves.toBeUndefined();
  });
});
