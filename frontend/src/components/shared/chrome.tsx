/* Lightweight layout/state primitives kept free of heavy picker/chart dependencies. */
import { Component, type ErrorInfo, type ReactNode } from "react";
import { useTranslation, withTranslation, type WithTranslation } from "react-i18next";
import type { LucideIcon } from "lucide-react";
import { AlertTriangle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { useLoadErrorCard } from "@/lib/loadError";
import { cn } from "@/lib/utils";

export function EmptyState({
  icon: Icon,
  title,
  description,
  action,
}: {
  icon: LucideIcon;
  title: string;
  description?: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center rounded-[10px] border border-dashed border-border bg-card/60 py-12 px-4 text-center">
      <div className="mb-3 inline-flex h-12 w-12 items-center justify-center rounded-lg border border-border bg-raised text-muted-foreground">
        <Icon className="h-6 w-6" aria-hidden="true" />
      </div>
      <h3 className="text-base font-semibold tracking-[-0.01em] mb-1">{title}</h3>
      {description && <p className="text-sm text-muted-foreground max-w-sm">{description}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

/** Shown instead of content that could not be loaded: what failed, what is safe, Retry. */
export function ErrorState({ onRetry, message }: { onRetry?: () => void; message?: string }) {
  const { t } = useTranslation();
  useLoadErrorCard();
  return (
    <div
      role="alert"
      className="flex flex-col items-center gap-3 rounded-[10px] border border-[var(--k-danger-ring)] bg-dangerBg/80 py-10 px-4 text-center"
    >
      <AlertTriangle className="h-7 w-7 text-[var(--k-danger-light)]" aria-hidden="true" />
      <div className="space-y-1 text-sm">
        <p className="text-foreground">{message ?? t("errors.loadFailed")}</p>
        {!message && <p className="text-muted-foreground">{t("errors.dataSafe")}</p>}
      </div>
      {onRetry && (
        <Button variant="outline" size="sm" onClick={onRetry}>
          {t("actions.retry")}
        </Button>
      )}
    </div>
  );
}

export function PageSkeleton() {
  return (
    <div className="space-y-6" aria-busy="true">
      <Card>
        <CardHeader className="space-y-3">
          <Skeleton className="h-7 w-1/3" />
          <Skeleton className="h-4 w-1/4" />
        </CardHeader>
      </Card>
      <Card>
        <CardContent className="space-y-3 pt-6">
          {Array.from({ length: 5 }, (_, i) => (
            <Skeleton key={i} className="h-10 w-full" />
          ))}
        </CardContent>
      </Card>
    </div>
  );
}

export function ListSkeleton({ rows = 5 }: { rows?: number }) {
  return (
    <div className="space-y-2" aria-busy="true">
      {Array.from({ length: rows }, (_, i) => (
        <Skeleton key={i} className="h-10 w-full" />
      ))}
    </div>
  );
}

interface BoundaryProps extends WithTranslation {
  children: ReactNode;
  compact?: boolean;
}

class Boundary extends Component<BoundaryProps, { error: Error | null }> {
  state = { error: null as Error | null };
  static getDerivedStateFromError(error: Error) {
    return { error };
  }
  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("ErrorBoundary caught:", error, info.componentStack);
  }
  render() {
    const { t, compact, children } = this.props;
    if (!this.state.error) return children;
    return (
      <div
        role="alert"
        className={cn(
          "flex items-center gap-3 text-center",
          compact
            ? "rounded-lg border border-[var(--k-danger-ring)] bg-[var(--k-danger-bg)] p-4"
            : "flex-col justify-center py-16",
        )}
      >
        <AlertTriangle
          className={
            compact
              ? "h-5 w-5 text-[var(--k-danger-light)]"
              : "h-12 w-12 text-[var(--k-danger-light)]"
          }
          aria-hidden="true"
        />
        <p className="text-sm text-muted-foreground">{t("common:errors.unexpected")}</p>
        <Button variant="outline" size="sm" onClick={() => this.setState({ error: null })}>
          {t("common:actions.retry")}
        </Button>
      </div>
    );
  }
}

/** Translations come from the hook HOC, so they follow language changes. */
export const ErrorBoundary = withTranslation()(Boundary);

export function FieldError({ id, message }: { id: string; message?: string }) {
  if (!message) return null;
  return (
    <p id={id} className="text-xs font-medium text-[var(--k-danger-light)]" role="alert">
      {message}
    </p>
  );
}
