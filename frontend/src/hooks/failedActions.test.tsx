import { ApolloError } from "@apollo/client";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { UPDATE_PROFILE } from "@/graphql/account";
import { SET_ARTIST_FAVORITE, SET_SONG_FAVORITE } from "@/graphql/library";
import { useAuth } from "@/contexts/AuthContext";
import i18n from "@/i18n";
import { tellFailure } from "@/lib/errors";
import { toast } from "@/lib/toast";
import { renderWithProviders, testUser } from "@/test/utils";
import { useFavorite } from "./useFavorite";
import { useLanguageSwitch } from "./useLanguageSwitch";

function Page() {
  const { user } = useAuth();
  const favorite = useFavorite();
  const { setLanguage } = useLanguageSwitch();
  return (
    <>
      <p>{user?.name}</p>
      <button onClick={() => favorite.song("s1", true)}>song</button>
      <button onClick={() => favorite.artist("a1", true)}>artist</button>
      <button onClick={() => setLanguage("ja")}>language</button>
      <button onClick={() => setLanguage("en")}>back to English</button>
    </>
  );
}

describe("a change without a form of its own", () => {
  const error = vi.spyOn(toast, "error");
  // or the message is there before the other language is
  beforeAll(() => i18n.loadLanguages("ja"));
  beforeEach(() => void error.mockReset());
  afterEach(() => i18n.changeLanguage("en"));

  const offline = new Error("offline");
  it.each([
    [
      "song",
      { query: SET_SONG_FAVORITE, variables: { songId: "s1", favorite: true } },
      "Favourite not changed. No connection to the server.",
    ],
    [
      "artist",
      { query: SET_ARTIST_FAVORITE, variables: { artistId: "a1", favorite: true } },
      "Favourite not changed. No connection to the server.",
    ],
    [
      "language",
      { query: UPDATE_PROFILE, variables: { input: { language: "ja" } } },
      "言語をプロフィールに保存できませんでした。サーバーに接続できません。",
    ],
  ])("says what failed as well as why (%s)", async (button, request, text) => {
    renderWithProviders(<Page />, [{ request, error: offline, delay: 100 }]);
    await screen.findByText("太郎"); // signed in
    fireEvent.click(screen.getByRole("button", { name: button }));
    await waitFor(() => expect(error).toHaveBeenCalled());
    expect(error.mock.calls.map(([said]) => said)).toEqual([text]);
  });

  it.each([
    ["import", "Import failed. No connection to the server."],
    ["confirmation", "Confirmation e-mail not sent. No connection to the server."],
    ["signOutEverywhere", "Signing out everywhere failed. No connection to the server."],
  ] as const)("has a sentence for every action (%s)", (what, text) => {
    tellFailure(what, new ApolloError({ networkError: offline }), i18n.t);
    expect(error).toHaveBeenCalledWith(text, { key: what });
  });

  const refused = (code: string, more = {}) =>
    new ApolloError({ graphQLErrors: [{ message: "x", extensions: { code, ...more } }] });

  it("does not ask to sign in: the message appears when that is done", () => {
    tellFailure("favorite", refused("UNAUTHENTICATED"), i18n.t);
    expect(error).toHaveBeenCalledWith("Favourite not changed.", { key: "favorite" });
  });

  it("replaces an outdated number of seconds instead of queueing it", () => {
    tellFailure("confirmation", refused("RATE_LIMITED", { retryAfterSeconds: 60 }), i18n.t);
    tellFailure("confirmation", refused("RATE_LIMITED", { retryAfterSeconds: 58 }), i18n.t);
    expect(new Set(error.mock.calls.map(([, options]) => options?.key)).size).toBe(1);
    expect(error.mock.lastCall![0]).toContain("58 seconds");
  });

  it("does not switch back to the old language while the new one is being saved", async () => {
    const languages: string[] = [];
    const note = (language: string) => languages.push(language);
    renderWithProviders(<Page />, [
      {
        request: { query: UPDATE_PROFILE, variables: { input: { language: "ja" } } },
        delay: 200,
        result: { data: { updateProfile: { ...testUser, language: "ja" } } },
      },
    ]);
    await screen.findByText("太郎");
    i18n.on("languageChanged", note);
    fireEvent.click(screen.getByRole("button", { name: "language" }));
    await new Promise((resolve) => setTimeout(resolve, 400));
    i18n.off("languageChanged", note);
    expect(languages).toEqual(["ja"]);
  });

  it("stays with the last choice when two are saved one after the other", async () => {
    const languages: string[] = [];
    const note = (language: string) => languages.push(language);
    const saved = (language: "en" | "ja") => ({
      request: { query: UPDATE_PROFILE, variables: { input: { language } } },
      delay: 300,
      result: { data: { updateProfile: { ...testUser, language } } },
    });
    renderWithProviders(<Page />, [saved("ja"), saved("en")]);
    await screen.findByText("太郎");
    i18n.on("languageChanged", note);
    fireEvent.click(screen.getByRole("button", { name: "language" }));
    await waitFor(() => expect(languages).toEqual(["ja"]));
    await new Promise((resolve) => setTimeout(resolve, 100));
    fireEvent.click(screen.getByRole("button", { name: "back to English" }));
    await new Promise((resolve) => setTimeout(resolve, 700));
    i18n.off("languageChanged", note);
    expect(languages).toEqual(["ja", "en"]);
  });
});
