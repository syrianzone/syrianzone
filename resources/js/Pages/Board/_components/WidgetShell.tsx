import type { ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';
import { cn } from '@/Lib/utils';
import { Button } from '@/Components/ui/button';
import { ScrollArea } from '@/Components/ui/scroll-area';
import { useTileActions } from './TileChrome';

// Every widget's chrome and every non-happy state lives here, so no widget ships
// its own spinner and they all degrade the same way.
//
// scroll: the shell wraps the body in a shadcn ScrollArea by default, so list
// widgets get one styled, auto-hiding scrollbar instead of the native one. A
// widget that owns its own scroll region (notes' textarea, todo's list) passes
// scroll={false} and manages it, so the two never stack.
//
// The viewport's inner box is a grid at least as tall as the tile, so a View can
// centre itself with h-full and still scroll when it is taller. Give it one root
// element: two would share the spare height.
export function WidgetShell(props: {
  title: string;
  icon: LucideIcon;
  loading?: boolean;
  refreshing?: boolean;
  error?: string | null;
  empty?: boolean;
  emptyText?: string;
  onRetry?: () => void;
  scroll?: boolean;
  children?: ReactNode;
}) {
  const Icon = props.icon;
  const showBody = !props.loading && !props.error && !props.empty;
  const scroll = props.scroll ?? true;
  const tileActions = useTileActions();

  return (
    <div dir="rtl" aria-busy={props.loading || props.refreshing} className="relative flex h-full min-h-0 flex-col overflow-hidden rounded-xl border border-border bg-card">
      {/* No live region here: a board of polling tiles would talk on every
          background refetch. aria-busy is enough for the loading state. */}

      <div className="flex shrink-0 items-center gap-2 border-b border-border px-3 py-2">
        {/* the narrowest tile has no room for the icon beside the edit controls */}
        {!tileActions && <Icon className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />}
        <h2 className="min-w-0 flex-1 truncate text-sm font-semibold text-foreground">{props.title}</h2>
        {tileActions}
      </div>

      <div className="min-h-0 flex-1 overflow-hidden">
        {!props.loading && props.error && (
          <div role="alert" className="flex h-full items-center justify-center gap-3 px-3">
            <p className="min-w-0 text-sm leading-tight text-destructive">{props.error}</p>
            {props.onRetry && (
              <Button type="button" variant="outline" size="sm" className="shrink-0" onClick={props.onRetry}>
                إعادة المحاولة
              </Button>
            )}
          </div>
        )}

        {!props.loading && !props.error && props.empty && (
          <div className="flex h-full items-center justify-center p-3">
            <p className="text-center text-sm text-muted-foreground">{props.emptyText ?? 'لا توجد بيانات'}</p>
          </div>
        )}

        {showBody && (scroll ? <ScrollArea className="h-full" viewportClassName="[&>div]:!grid [&>div]:min-h-full [&>div]:grid-cols-[minmax(0,1fr)]">{props.children}</ScrollArea> : props.children)}
      </div>
    </div>
  );
}
