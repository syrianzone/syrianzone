import { useState } from 'react';
import { Check, Pencil, Plus, X } from 'lucide-react';
import { cn } from '@/Lib/utils';
import { Input } from '@/Components/ui/input';
import { confirmDialog } from '@/Lib/confirm';
import { DEFAULT_DASHBOARD_NAME } from '../_lib/doc';
import { MAX_DASHBOARDS } from '../_lib/layout';
import type { BoardDoc } from '../_lib/types';

// Tabs are a view over doc.dashboards; there is no separate tab state.
export function DashboardTabs(props: {
  doc: BoardDoc;
  editing: boolean;
  onSelect: (id: string) => void;
  onAdd: () => void;
  onRename: (id: string, name: string) => void;
  onRemove: (id: string) => void;
}) {
  const [renaming, setRenaming] = useState<string | null>(null);
  const [draft, setDraft] = useState('');

  async function remove(id: string, name: string) {
    const ok = await confirmDialog({
      title: `حذف اللوحة «${name}»؟`,
      description: 'ستُحذف كل الويدجت فيها',
      confirmText: 'حذف',
      destructive: true,
    });
    if (ok) props.onRemove(id);
  }

  function commit() {
    const name = draft.trim();
    if (renaming && name) props.onRename(renaming, name.slice(0, 40));
    setRenaming(null);
  }

  // One dashboard nobody has named leaves nothing to switch between.
  const [first, ...others] = props.doc.dashboards;
  if (!props.editing && others.length === 0 && first.name === DEFAULT_DASHBOARD_NAME) return null;

  return (
    <div dir="rtl" className="mb-3 flex items-center gap-1.5 overflow-x-auto pb-1">
      {props.doc.dashboards.map((d) => {
        const active = d.id === props.doc.activeId;

        if (renaming === d.id) {
          return (
            <span key={d.id} className="flex shrink-0 items-center gap-1">
              <Input
                autoFocus
                value={draft}
                maxLength={40}
                onChange={(e) => setDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    // Enter that confirms an IME candidate must not rename.
                    if (e.nativeEvent.isComposing || e.keyCode === 229) return;
                    commit();
                  }
                  if (e.key === 'Escape') setRenaming(null);
                }}
                onBlur={commit}
                className="h-8 w-32"
              />
              <button type="button" aria-label="حفظ" onClick={commit} className="inline-flex min-h-6 min-w-6 items-center justify-center rounded p-1 text-muted-foreground hover:text-foreground">
                <Check className="h-3.5 w-3.5" />
              </button>
            </span>
          );
        }

        return (
          <span
            key={d.id}
            className={cn(
              'flex h-9 shrink-0 items-center rounded-full border px-1 text-sm transition-colors',
              active ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-card text-muted-foreground',
            )}
          >
            <button
              type="button"
              aria-current={active ? 'true' : undefined}
              onClick={() => props.onSelect(d.id)}
              className="h-full max-w-40 truncate rounded-full px-3"
            >
              {d.name}
            </button>

            {props.editing && active && (
              <>
                <button
                  type="button"
                  aria-label="إعادة تسمية"
                  onClick={() => { setRenaming(d.id); setDraft(d.name); }}
                  className="inline-flex h-8 w-8 items-center justify-center rounded-full opacity-80 hover:opacity-100"
                >
                  <Pencil className="h-3 w-3" />
                </button>
                {/* the last dashboard is not removable: the document must always have one */}
                {props.doc.dashboards.length > 1 && (
                  <button
                    type="button"
                    aria-label="حذف اللوحة"
                    onClick={() => void remove(d.id, d.name)}
                    className="inline-flex h-8 w-8 items-center justify-center rounded-full opacity-80 hover:opacity-100"
                  >
                    <X className="h-3 w-3" />
                  </button>
                )}
              </>
            )}
          </span>
        );
      })}

      {props.editing && props.doc.dashboards.length < MAX_DASHBOARDS && (
        <button
          type="button"
          aria-label="لوحة جديدة"
          onClick={props.onAdd}
          className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-border bg-card text-muted-foreground hover:text-foreground"
        >
          <Plus className="h-3.5 w-3.5" />
        </button>
      )}
    </div>
  );
}
