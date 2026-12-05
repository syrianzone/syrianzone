import React from 'react';
import ResponsiveSettingsDialog from '@/Domain/prayer/ResponsiveSettingsDialog';
import type { DhikrEntry } from '@/Domain/adhkar/data';

interface Props {
  entry: DhikrEntry | null;
  onClose: () => void;
}

export default function DhikrInfoDialog({ entry, onClose }: Props) {
  return (
    <ResponsiveSettingsDialog
      open={entry !== null}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title="المصدر والفضل"
      description={entry?.count_description ? `التكرار المأثور: ${entry.count_description}` : 'تفاصيل الذكر وتخريجه'}
      contentClassName="sm:max-w-lg"
    >
      {entry && (
        <div className="space-y-4 pt-1 text-sm leading-relaxed">
          {entry.fadl && (
            <section className="rounded-xl border border-primary/20 bg-primary/5 p-3.5">
              <h3 className="mb-1 text-xs font-bold text-primary">الفضل</h3>
              <p className="whitespace-pre-line leading-7 text-foreground">{entry.fadl}</p>
            </section>
          )}

          {entry.source && (
            <section className="space-y-1">
              <h3 className="text-xs font-bold text-foreground">المصدر والتخريج</h3>
              <p className="whitespace-pre-line leading-7 text-muted-foreground">{entry.source}</p>
            </section>
          )}

          {entry.hadith_text && (
            <section className="space-y-1 border-t border-border/60 pt-3">
              <h3 className="text-xs font-bold text-foreground">نص الحديث</h3>
              <p className="whitespace-pre-line leading-8 text-muted-foreground">{entry.hadith_text}</p>
            </section>
          )}

          {entry.explanation && (
            <section className="space-y-1 border-t border-border/60 pt-3">
              <h3 className="text-xs font-bold text-foreground">شرح المفردات</h3>
              <p className="whitespace-pre-line leading-7 text-muted-foreground">{entry.explanation}</p>
            </section>
          )}
        </div>
      )}
    </ResponsiveSettingsDialog>
  );
}
