import { useId, useState, useEffect } from "react";
import { useSearchParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { leavePage, setAccountMarker } from "@/lib/accountPage";
import { CLIENT_HEADER, isAccountChanged, requestHeaders, sessionEvents } from "@/lib/apollo";

type Methods = { enabled: boolean; linked?: boolean; password?: boolean; proof?: boolean };
async function request(action: string, params: Record<string, string> = {}) {
  const res = await fetch("/api/auth/google", {
    method: "POST",
    credentials: "include",
    headers: {
      "Content-Type": "application/json",
      ...(action === "login" ? CLIENT_HEADER : requestHeaders()),
    },
    body: JSON.stringify({ action, ...params }),
    cache: "no-store",
  });
  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as { errors?: object[] };
    if (isAccountChanged(body.errors)) sessionEvents.emit("switched");
    throw new Error("Google");
  }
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
  const id = useId();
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
      if (action === "disconnect") {
        setAccountMarker(""); // the server ended every session
        leavePage("/login");
      } else location.assign(data.url);
    } catch {
      setSubmitFailed(true);
      setBusy(false);
    }
  }
  if (!methods?.enabled && !methods?.linked && !failed) return null;
  const isDisconnect = action === "disconnect";
  const buttonStyle = isDisconnect
    ? "border-[var(--k-danger-ring)] bg-dangerBg/50 text-[var(--k-danger-light)] hover:bg-dangerBg hover:text-[var(--k-danger-light)]"
    : "bg-white border-[#747775] text-[#1f1f1f] hover:bg-zinc-100 hover:text-black dark:bg-[#131314] dark:border-[#8e918f] dark:text-[#e3e3e3] dark:hover:bg-[#1e1f22] dark:hover:text-white";
  const actionButton =
    methods?.enabled || isDisconnect ? (
      <Button
        type={requiresPassword ? "submit" : "button"}
        variant="outline"
        className={`${buttonStyle} rounded-md px-3.5 gap-2.5 min-h-11 ${next ? "w-full" : "w-full sm:w-auto"}`}
        disabled={busy || (requiresPassword && !password)}
        onClick={requiresPassword ? undefined : () => void start()}
      >
        <img src="/google-g.svg" alt="" width="20" height="20" />
        {t(`google.${action}`)}
      </Button>
    ) : (
      <p className="text-sm text-muted-foreground">{t("google.disabled")}</p>
    );
  return (
    <section
      className={
        next
          ? "mb-4 space-y-4"
          : "rounded-[10px] border border-border bg-card obsidian-specular p-5 space-y-4"
      }
      aria-label={t("google.heading")}
    >
      {!next && (
        <div className="space-y-1.5">
          <h2 className="text-base font-semibold tracking-[-0.015em] flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
            {t("google.heading")}
          </h2>
          <p className="text-sm text-muted-foreground">
            {methods?.password ? t("google.password") : t("google.only")}
          </p>
          {methods?.linked && (
            <p className="text-sm font-medium text-[var(--k-known-text)]">{t("google.linked")}</p>
          )}
          {methods?.proof && (
            <p role="status" className="text-sm text-[var(--k-primary-light)]">
              {t("google.proof")}
            </p>
          )}
          {result === "done" && (
            <p role="status" className="text-sm text-[var(--k-known-text)]">
              {t("google.done")}
            </p>
          )}
          {result === "welcome" && (
            <p role="status" className="text-sm text-[var(--k-known-text)]">
              {t("google.welcome")}
            </p>
          )}
          {isDisconnect && (
            <p className="text-sm text-muted-foreground">{t("google.disconnectHint")}</p>
          )}
        </div>
      )}
      {failed && (
        <p
          role="alert"
          className="rounded-md border border-[var(--k-danger-ring)] bg-[var(--k-danger-bg)] p-3 text-sm text-[var(--k-danger-light)]"
        >
          {t("google.failed")}
        </p>
      )}
      {!next && requiresPassword ? (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void start();
          }}
          className="space-y-4"
        >
          <div className="space-y-2 max-w-sm">
            <Label htmlFor={`${id}-pw`}>{t("fields.password")}</Label>
            <Input
              id={`${id}-pw`}
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </div>
          {actionButton}
        </form>
      ) : (
        actionButton
      )}
      {next && (methods?.enabled || isDisconnect) && (
        <div className="relative flex items-center py-0.5" aria-hidden="true">
          <div className="flex-1 border-t border-border" />
          <span className="px-3 text-xs uppercase tracking-[0.06em] text-muted-foreground">
            {t("google.or")}
          </span>
          <div className="flex-1 border-t border-border" />
        </div>
      )}
    </section>
  );
}
