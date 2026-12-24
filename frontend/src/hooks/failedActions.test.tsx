import { fireEvent, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { UPDATE_PROFILE } from "@/graphql/account";
import { useAuth } from "@/contexts/AuthContext";
import i18n from "@/i18n";
import { renderWithProviders, testUser } from "@/test/utils";
import { useLanguageSwitch } from "./useLanguageSwitch";

function Page() {
  const { user } = useAuth();
  const { setLanguage } = useLanguageSwitch();
  return (
    <>
      <p>{user?.name}</p>
      <button onClick={() => setLanguage("ja")}>language</button>
    </>
  );
}

describe("a change without a form of its own", () => {
  afterEach(() => i18n.changeLanguage("en"));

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
});
