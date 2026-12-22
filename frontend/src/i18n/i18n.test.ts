import { describe, expect, it } from "vitest";
import i18n from "@/i18n";

describe("language", () => {
  it("keeps <html lang> in sync and loads Japanese on demand", async () => {
    try {
      await i18n.changeLanguage("ja");
      await i18n.loadNamespaces("common");
      expect(document.documentElement.lang).toBe("ja");
      expect(i18n.t("common:nav.songs")).toBe("曲");
    } finally {
      await i18n.changeLanguage("en");
    }
    expect(document.documentElement.lang).toBe("en");
  });

  it("leaks Japanese across tests unless global afterEach resets language", async () => {
    await i18n.changeLanguage("ja");
    await i18n.loadNamespaces("common");
    expect(i18n.resolvedLanguage).toBe("ja");
  });

  it("starts back in English after the previous test switched to Japanese", () => {
    expect(i18n.resolvedLanguage).toBe("en");
    expect(document.documentElement.lang).toBe("en");
  });
});

describe("unusual browser locales", () => {
  it("never hands Intl an invalid tag (regression: 'en-US@posix' crashed the songs page)", async () => {
    const { intlLocale } = await import("@/i18n");
    try {
      await i18n.changeLanguage("en-US@posix");
      expect(i18n.resolvedLanguage).toBe("en");
      expect(() => "a".localeCompare("b", intlLocale())).not.toThrow();
      expect(intlLocale()).toBe("en-US");
      await i18n.changeLanguage("ja-JP");
      expect(intlLocale()).toBe("ja-JP");
    } finally {
      await i18n.changeLanguage("en");
    }
  });
});
