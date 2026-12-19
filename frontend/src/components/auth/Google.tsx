import { useState, useEffect } from "react";
import { useSearchParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

type Methods = { enabled: boolean; linked?: boolean; password?: boolean; proof?: boolean };
async function request(action: string, params: Record<string, string> = {}) {
  const res = await fetch("/api/auth/google", {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json", "X-MyUta-Client": "web" },
    body: JSON.stringify({ action, ...params }),
    cache: "no-store",
  });
  if (!res.ok) throw new Error("Google");
  return res.status === 204 ? {} : await res.json();
}
export function useMethods(userId = "", version = 0) {
  const [methods, set] = useState<Methods>();
  useEffect(() => {
    let active = true;
    void request("status")
      .then((result) => {
        if (active) set(result);
      })
      .catch(() => {
        if (active) set((prev) => prev ?? { enabled: false });
      });
    return () => {
      active = false;
    };
  }, [userId, version]);
  return methods;
}
export function GoogleLogin({ next }: { next: string }) {
  const methods = useMethods();
  return <GoogleControl methods={methods} next={next} />;
}
export function GoogleControl({ methods, next }: { methods?: Methods; next?: string }) {
  const { t, i18n } = useTranslation("auth");
  const [params] = useSearchParams();
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const resume = () => {
      setBusy(false);
      setPassword("");
    };
    window.addEventListener("pageshow", resume);
    return () => window.removeEventListener("pageshow", resume);
  }, []);
  const result = params.get("google");
  const [submitFailed, setSubmitFailed] = useState(false);
  const failed = submitFailed || result === "failed";
  const action = next
    ? "login"
    : !methods?.linked
      ? "link"
      : methods.password
        ? "disconnect"
        : "prove";
  const requiresPassword = action === "link" || action === "disconnect";
  async function start() {
    if (busy) return;
    setBusy(true);
    setSubmitFailed(false);
    try {
      const data = await request(action, {
        next: next ?? "/profile",
        locale: i18n.language.startsWith("ja") ? "ja" : "en",
        password,
      });
      setPassword("");
      location.assign(action === "disconnect" ? "/login" : data.url);
    } catch {
      setSubmitFailed(true);
      setBusy(false);
    }
  }
  if (!methods?.enabled && !methods?.linked && !failed) return null;
  const actionButton =
    methods?.enabled || action === "disconnect" ? (
      <Button
        type={requiresPassword ? "submit" : "button"}
        variant="outline"
        className="bg-white border-[#747775] text-[#1f1f1f] hover:bg-zinc-100 hover:text-black rounded px-3 gap-2.5 min-h-11 w-full sm:w-auto"
        disabled={busy || (requiresPassword && !password)}
        onClick={requiresPassword ? undefined : () => void start()}
      >
        <img src="/google-g.svg" alt="" width="20" height="20" />
        {t(`google.${action}`)}
      </Button>
    ) : (
      <p>{t("google.disabled")}</p>
    );
  return (
    <section
      className={next ? "mb-5" : "rounded-xl border bg-card p-5 space-y-3"}
      aria-label={t("google.heading")}
    >
      {!next && (
        <>
          <h2 className="text-lg font-semibold">{t("google.heading")}</h2>
          <p>{methods?.password ? t("google.password") : t("google.only")}</p>
          {methods?.linked && <p>{t("google.linked")}</p>}
          {methods?.proof && <p role="status">{t("google.proof")}</p>}
          {result === "done" && <p role="status">{t("google.done")}</p>}
          {result === "welcome" && <p role="status">{t("google.welcome")}</p>}
          {action === "disconnect" && <p>{t("google.disconnectHint")}</p>}
        </>
      )}
      {failed && (
        <p role="alert" className="text-sm text-destructive">
          {t("google.failed")}
        </p>
      )}
      {!next && requiresPassword ? (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void start();
          }}
          className="space-y-3"
        >
          <label className="block max-w-sm">
            {t("fields.password")}
            <Input
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </label>
          {actionButton}
        </form>
      ) : (
        actionButton
      )}
    </section>
  );
}
