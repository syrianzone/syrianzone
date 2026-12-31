import React from 'react';
import { AlertTriangle, Home, RotateCcw } from 'lucide-react';
import { Button } from '@/Components/ui/button';

interface ErrorBoundaryProps {
  children: React.ReactNode;
  /** Changing this value (e.g. current pathname) automatically clears a caught error. */
  resetKey?: string;
  /** Shown instead of the recovery screen, e.g. null for an optional part of the shell. */
  fallback?: React.ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  error: Error | null;
}

interface ErrorReportingWindow extends Window {
  Sentry?: {
    captureException?: (error: Error, context?: Record<string, unknown>) => void;
  };
}

/**
 * Top-level Arabic RTL React error boundary.
 *
 * Catches uncaught render errors inside `<main>` so the navbar/footer shell
 * stays responsive and the visitor gets a clear Arabic recovery screen using
 * semantic theme tokens only.
 */
export class ErrorBoundary extends React.Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { hasError: true, error };
  }

  componentDidUpdate(prevProps: ErrorBoundaryProps): void {
    if (this.state.hasError && prevProps.resetKey !== this.props.resetKey) {
      this.setState({ hasError: false, error: null });
    }
  }

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    if (typeof window === 'undefined') return;
    const win = window as ErrorReportingWindow;
    if (typeof win.Sentry?.captureException === 'function') {
      win.Sentry.captureException(error, {
        extra: { componentStack: info.componentStack },
      });
    } else if (typeof win.reportError === 'function') {
      win.reportError(error);
    }
  }

  private handleReload = (): void => {
    if (typeof window !== 'undefined') {
      window.location.reload();
    }
  };

  render(): React.ReactNode {
    if (!this.state.hasError) {
      return this.props.children;
    }
    if (this.props.fallback !== undefined) return this.props.fallback;

    return (
      <div
        dir="rtl"
        role="alert"
        className="mx-auto flex min-h-[55dvh] w-full max-w-xl flex-col items-center justify-center px-4 py-12 text-center"
      >
        <div className="w-full rounded-2xl border border-border bg-card p-6 text-card-foreground shadow-sm sm:p-8">
          <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-destructive/10 text-destructive">
            <AlertTriangle className="h-6 w-6" aria-hidden="true" />
          </div>
          <h1 className="text-xl font-bold tracking-tight text-foreground sm:text-2xl">
            حدث خطأ غير متوقع
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
            تعذّر عرض هذه الصفحة بسبب خلل مؤقت. يمكنك إعادة تحميل الصفحة أو العودة إلى الصفحة الرئيسية.
          </p>
          <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
            <Button type="button" onClick={this.handleReload} className="gap-2">
              <RotateCcw className="h-4 w-4" aria-hidden="true" />
              <span>إعادة تحميل الصفحة</span>
            </Button>
            <Button asChild variant="outline" className="gap-2">
              <a href="/">
                <Home className="h-4 w-4" aria-hidden="true" />
                <span>العودة إلى الرئيسية</span>
              </a>
            </Button>
          </div>
        </div>
      </div>
    );
  }
}

export default ErrorBoundary;
