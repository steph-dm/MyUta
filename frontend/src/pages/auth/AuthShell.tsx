import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ThemeToggle } from "@/components/ui/theme-toggle";
import LanguageSelector from "@/components/shared/LanguageSelector";

export default function AuthShell({
  title,
  subtitle,
  children,
  footer,
}: {
  title: string;
  subtitle?: string;
  children: ReactNode;
  footer?: ReactNode;
}) {
  const { t } = useTranslation();
  return (
    <main className="relative flex min-h-screen flex-col items-center justify-center bg-background p-4 pt-20">
      <div className="k-beam fixed inset-x-0 top-0 pointer-events-none" aria-hidden="true" />
      <div className="absolute top-4 right-4 flex items-center gap-2.5">
        <LanguageSelector />
        <ThemeToggle />
      </div>
      <Link to="/" className="mb-6 flex touch:min-h-11 items-center gap-2.5">
        <img src="/favicon.svg" alt="" className="h-8 w-8 shrink-0 rounded-md" />
        <span className="text-lg font-semibold tracking-[-0.02em]">{t("appName")}</span>
        <span className="text-[10px] text-[var(--k-primary-light)]" aria-hidden="true">
          ◆
        </span>
      </Link>
      <Card className="relative w-full max-w-md overflow-hidden border-[var(--k-border-strong)]">
        <div className="k-beam" aria-hidden="true" />
        <CardHeader className="space-y-1.5 text-center pt-6">
          <CardTitle as="h1" className="text-xl font-semibold tracking-[-0.02em]">
            {title}
          </CardTitle>
          {subtitle && <CardDescription>{subtitle}</CardDescription>}
        </CardHeader>
        <CardContent className="space-y-4">
          {children}
          {footer && <div className="pt-1 text-center text-sm text-muted-foreground">{footer}</div>}
        </CardContent>
      </Card>
    </main>
  );
}
