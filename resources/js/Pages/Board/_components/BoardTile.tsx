import { Suspense, useEffect } from 'react';
import { useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { GripVertical, LogIn, MapPin, Settings, X } from 'lucide-react';
import { useAuth } from '@/Contexts/AuthContext';
import { Button } from '@/Components/ui/button';
import { confirmDialog } from '@/Lib/confirm';
import { findWidget } from '../_lib/registry';
import { spanAt } from '../_lib/layout';
import type { Breakpoint, WidgetInstance, WidgetSize } from '../_lib/types';
import { WidgetShell } from './WidgetShell';
import { MissingWidget } from './MissingWidget';
import { TileChromeProvider } from './TileChrome';
import { SizeMenu } from './SizeMenu';
import { useGeo } from './GeoProvider';

// Capability gates live here, never inside a widget: a widget body should be
// able to assume it is allowed to run.
//
// The tile is not a resize surface: sizes are chosen from SizeMenu, which offers
// only the sizes the widget declares (docs/modules/board.md §4).
export function BoardTile(props: {
  widget: WidgetInstance;
  breakpoint: Breakpoint;
  editing: boolean;
  onRemove: () => void;
  onResize: (size: WidgetSize) => void;
  onConfigure: () => void;
  onConfigChange: (patch: Record<string, unknown>) => void;
}) {
  const { user } = useAuth();
  const def = findWidget(props.widget.d);
  const sortable = useSortable({ id: props.widget.i, disabled: !props.editing });

  const style = {
    gridColumn: `span ${spanAt(props.widget.w, props.breakpoint)}`,
    gridRow: `span ${props.widget.h}`,
    transform: CSS.Translate.toString(sortable.transform),
    transition: sortable.transition,
    zIndex: sortable.isDragging ? 20 : undefined,
    opacity: sortable.isDragging ? 0.85 : undefined,
    position: 'relative' as const,
  };

  async function remove() {
    const ok = await confirmDialog({
      title: def ? `حذف «${def.name}» من اللوحة؟` : 'حذف الويدجت من اللوحة؟',
      description: 'ستُفقد إعدادات هذا الويدجت',
      confirmText: 'حذف',
      destructive: true,
    });
    if (ok) props.onRemove();
  }

  // Every tile has the same four controls, so each name says which widget it
  // acts on. The targets are 32px, like the size button beside them.
  const name = def?.name ?? 'الويدجت';
  const target = 'inline-flex h-8 w-8 items-center justify-center rounded text-muted-foreground';

  const actions = props.editing ? (
    <div className="-my-1 flex shrink-0 items-center">
      {def && (
        <SizeMenu
          name={def.name}
          def={def}
          size={{ w: props.widget.w, h: props.widget.h }}
          onResize={props.onResize}
        />
      )}
      {def && def.fields.length > 0 && (
        <button
          type="button"
          aria-label={`إعدادات ${name}`}
          onClick={props.onConfigure}
          className={`${target} hover:bg-accent hover:text-foreground`}
        >
          <Settings className="h-3.5 w-3.5" />
        </button>
      )}
      <button
        type="button"
        aria-label={`حذف ${name}`}
        onClick={() => void remove()}
        className={`${target} hover:bg-destructive/10 hover:text-destructive`}
      >
        <X className="h-3.5 w-3.5" />
      </button>
      {/* the handle is the only drag surface, so scrolling a list widget on
          touch never starts a drag */}
      <button
        type="button"
        aria-label={`نقل ${name}`}
        className={`${target} cursor-grab touch-none hover:bg-accent hover:text-foreground active:cursor-grabbing`}
        {...sortable.attributes}
        {...sortable.listeners}
      >
        <GripVertical className="h-3.5 w-3.5" />
      </button>
    </div>
  ) : null;

  return (
    <div ref={sortable.setNodeRef} style={style} className="relative h-full w-full">
      <TileChromeProvider actions={actions}>
        <TileBody {...props} def={def} authed={!!user} />
      </TileChromeProvider>
    </div>
  );
}

function TileBody(props: {
  widget: WidgetInstance;
  breakpoint: Breakpoint;
  editing: boolean;
  authed: boolean;
  def: ReturnType<typeof findWidget>;
  onRemove: () => void;
  onConfigChange: (patch: Record<string, unknown>) => void;
}) {
  const def = props.def;
  const geo = useGeo();
  const needsGeo = !!def?.requires.includes('geo');

  // ask once, on behalf of the widget, so a widget body never has to handle
  // the permission dance itself
  useEffect(() => {
    if (needsGeo && geo.status === 'idle') geo.request();
  }, [needsGeo, geo]);

  if (!def) {
    return <MissingWidget definitionId={props.widget.d} editing={props.editing} onRemove={props.onRemove} />;
  }

  if (def.requires.includes('auth') && !props.authed) {
    return (
      <WidgetShell title={def.name} icon={def.icon}>
        <div className="flex h-full flex-col items-center justify-center gap-2 p-3 text-center">
          <p className="text-sm text-muted-foreground">هذا الويدجت يتطلب تسجيل الدخول</p>
          <Button asChild variant="outline" size="sm">
            <a href="/auth/google">
              <LogIn className="me-1 h-4 w-4" />
              تسجيل الدخول
            </a>
          </Button>
        </div>
      </WidgetShell>
    );
  }

  if (needsGeo && geo.status !== 'granted') {
    if (geo.status === 'denied') {
      return (
        <WidgetShell title={def.name} icon={def.icon}>
          <div className="flex h-full flex-col items-center justify-center gap-2 p-3 text-center">
            <p className="text-sm text-muted-foreground">هذا الويدجت يحتاج إلى موقعك</p>
            <Button type="button" variant="outline" size="sm" onClick={geo.request}>
              <MapPin className="me-1 h-4 w-4" />
              تفعيل الموقع
            </Button>
          </div>
        </WidgetShell>
      );
    }
    return <WidgetShell title={def.name} icon={def.icon} loading />;
  }

  const Component = def.Component;

  return (
    <Suspense fallback={<WidgetShell title={def.name} icon={def.icon} loading />}>
      <Component
        instanceId={props.widget.i}
        config={props.widget.c}
        span={spanAt(props.widget.w, props.breakpoint)}
        rows={props.widget.h}
        breakpoint={props.breakpoint}
        editing={props.editing}
        onConfigChange={props.onConfigChange}
      />
    </Suspense>
  );
}
