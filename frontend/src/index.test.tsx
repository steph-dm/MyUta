import { screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/*
 * Starts the real app (index.tsx) with an invented server. What matters: the first drawing
 * waits for the translations and for nothing else, so that signing in and out keep working
 * while a page's code is late or missing.
 */
const user = {
  __typename: "User",
  id: "u1",
  email: "taro@example.com",
  emailVerified: true,
  name: "太郎",
  defaultMachineType: "DAM",
  language: "en",
  createdAt: "2026-01-01T00:00:00Z",
};

let asked: string[];
let drawn: number;
let unmount: () => void;
let finishTranslations: () => void;
const unhandled = vi.fn();

const never = () => new Promise<never>(() => undefined);

function serve(me: typeof user | null) {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init: { body: string }) => {
      if (url !== "/graphql") return never(); // is Google sign-in on offer?
      const { operationName } = JSON.parse(init.body) as { operationName: string };
      asked.push(operationName);
      if (operationName === "Me") return Response.json({ data: { me } });
      if (operationName === "Logout") return Response.json({ data: { logout: true } });
      return never();
    }),
  );
}

async function start(path: string, dashboard: () => Promise<unknown>) {
  window.history.replaceState(null, "", path);
  vi.doMock("@/pages/Dashboard", dashboard as never);
  // outside the mock: the test setup may load a second copy of the translations
  const ready = new Promise<void>((resolve) => (finishTranslations = resolve));
  vi.doMock("./i18n", async (original) => {
    const real = await original<typeof import("./i18n")>();
    return { ...real, i18nReady: Promise.all([real.i18nReady, ready]) };
  });
  vi.doMock("react-dom/client", async (original) => {
    const real = await original<typeof import("react-dom/client")>();
    const createRoot: typeof real.createRoot = (el, options) => {
      const root = real.createRoot(el, options);
      unmount = () => root.unmount();
      return {
        unmount,
        render: (ui) => {
          drawn++;
          root.render(ui);
        },
      };
    };
    return { ...real, createRoot };
  });
  await import("./index");
}

beforeEach(() => {
  vi.resetModules();
  document.body.innerHTML = '<div id="root"></div>';
  asked = [];
  drawn = 0;
  unhandled.mockClear();
  process.on("unhandledRejection", unhandled);
});

afterEach(() => {
  unmount();
  process.off("unhandledRejection", unhandled);
  for (const m of ["@/pages/Dashboard", "./i18n", "react-dom/client"]) vi.doUnmock(m);
  vi.resetModules();
  vi.unstubAllGlobals();
  sessionStorage.clear();
  localStorage.clear();
  window.history.replaceState(null, "", "/");
});

describe("the start of the app", () => {
  it("draws once, when the translations are there, and has asked for the page by then", async () => {
    serve(user);
    const page = vi.fn(never);
    await start("/dashboard", page);
    await new Promise((resolve) => setTimeout(resolve)); // everything that does not wait
    expect(drawn).toBe(0);
    expect(document.getElementById("root")).toBeEmptyDOMElement();

    finishTranslations();
    await waitFor(() => expect(drawn).toBe(1));
    await waitFor(() => expect(asked).toContain("Me"));
    await waitFor(() => expect(page).toHaveBeenCalled());
    expect(drawn).toBe(1);
  });

  it("asks who is signed in while the page's code never arrives", async () => {
    serve(user);
    await start("/dashboard", never);
    finishTranslations();
    await waitFor(() => expect(asked).toContain("Me"));
    expect(await screen.findByRole("navigation", { name: "Main navigation" })).toBeInTheDocument();
  });

  it("leads a signed-out visitor to the login, and asks for nothing private", async () => {
    serve(null);
    await start("/dashboard", never);
    finishTranslations();
    await waitFor(() => expect(window.location.pathname).toBe("/login"));
    expect(await screen.findByLabelText("Password")).toBeInTheDocument();
    expect(asked).toEqual(["Me"]);
  });

  it("finishes a sign-out that was not confirmed yet", async () => {
    serve(user);
    sessionStorage.setItem("myuta-signing-out", "u1");
    await start("/dashboard", never);
    finishTranslations();
    await waitFor(() => expect(asked).toContain("Logout"));
    // the last page of a sign-out; it comes 0.7 s later and must not reach the next test
    expect(await screen.findByText("You are logged out.")).toBeInTheDocument();
  });

  it("shows the error card when the page's code cannot be loaded", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    serve(user);
    await start("/dashboard", () => Promise.reject(new Error("404")));
    finishTranslations();
    expect(await screen.findByText("An unexpected error occurred.")).toBeInTheDocument();
    expect(unhandled).not.toHaveBeenCalled();
    vi.restoreAllMocks();
  });
});
