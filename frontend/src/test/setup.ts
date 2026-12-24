import "@testing-library/jest-dom/vitest";
import { afterEach, beforeAll } from "vitest";

// Most tests run in jsdom; the service-worker test runs in Node (no window).
const browser = typeof window !== "undefined";

if (browser) {
  // jsdom lacks these browser APIs used by Radix/cmdk, previews and the media-query hook.
  window.matchMedia ??= (query: string) =>
    ({
      matches: /min-width: (768|1024|1280)px/.test(query), // a desktop window
      media: query,
      onchange: null,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
      addListener: () => undefined,
      removeListener: () => undefined,
      dispatchEvent: () => false,
    }) as MediaQueryList;
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
  Element.prototype.scrollIntoView ??= function () {};
  Element.prototype.hasPointerCapture ??= () => false;
  URL.createObjectURL ??= () => "blob:test";
  URL.revokeObjectURL ??= () => undefined;
}

beforeAll(async () => {
  if (!browser) return;
  const { default: i18n, NAMESPACES } = await import("@/i18n");
  await i18n.changeLanguage("en");
  await i18n.loadNamespaces([...NAMESPACES]);
});

beforeAll(async () => {
  if (!browser) return;
  const { configure } = await import("@testing-library/react");
  configure({ asyncUtilTimeout: 4_000 }); // the default of 1 s is too short on a busy machine
});

afterEach(async () => {
  if (!browser) return;
  const { cleanup } = await import("@testing-library/react");
  cleanup();
  const { default: i18n } = await import("@/i18n");
  if (i18n.resolvedLanguage !== "en" || document.documentElement.lang !== "en") {
    await i18n.changeLanguage("en");
  }
  try {
    localStorage.removeItem("i18nextLng");
  } catch {
    // storage unavailable
  }
});
