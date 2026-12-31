import { memo } from 'react';
import { formatGregorianSyrianShort } from '@/Lib/syrian-date';
import { LIVE_SOURCES, orderedDatasets, periodAr, sourceAnchor } from '@/Domain/atlas/datasets';
import type { AtlasDataset } from '@/Domain/atlas/units';

/**
 * «المصادر والمنهجية»: one entry per release the page shows, numbered as the
 * card's citations are, then the live layer's sources. Each entry names its
 * publisher, links its dataset, and gives its licence, dates, method and
 * caveat, so every figure on the page can be traced to its origin.
 *
 * Memoized: it reads only `datasets` and `citations`, so a page state change
 * that does not touch them (hovering a unit, typing a search) must not rebuild
 * the whole list under the fold.
 */
export const SourcesSection = memo(function SourcesSection({ datasets, citations }: { datasets: readonly AtlasDataset[]; citations: ReadonlyMap<string, number> }) {
  return (
    <ol className="divide-y divide-border border-y border-border">
      {orderedDatasets(datasets).map((dataset) => (
        <li key={dataset.source} id={sourceAnchor(dataset.source)} className="scroll-mt-24 py-4">
          <Entry
            n={citations.get(dataset.source)}
            title={dataset.title_ar ?? dataset.source}
            url={dataset.landing_url}
            publisher={dataset.publisher_ar ?? dataset.publisher_en}
            facts={[
              dataset.reference_period ? `الفترة: ${periodAr(dataset.reference_period)}` : null,
              dataset.published_at ? `النشر: ${formatGregorianSyrianShort(dataset.published_at)}` : null,
              dataset.retrieved_at ? `الجلب: ${formatGregorianSyrianShort(dataset.retrieved_at)}` : null,
              dataset.licence ? `الترخيص: ${dataset.licence}` : null,
            ]}
            method={dataset.method_ar}
            caveat={dataset.caveat_ar}
          />
        </li>
      ))}
      {LIVE_SOURCES.map((live) => (
        <li key={live.source} id={sourceAnchor(live.source)} className="scroll-mt-24 py-4">
          <Entry
            n={citations.get(live.source)}
            title={live.title_ar}
            url={live.landing_url}
            publisher={live.publisher_ar}
            facts={['قراءة حيّة لا تُخزَّن', `الترخيص: ${live.licence}`]}
            method={live.method_ar}
            caveat={live.caveat_ar}
          />
        </li>
      ))}
    </ol>
  );
});

function Entry({
  n,
  title,
  url,
  publisher,
  facts,
  method,
  caveat,
}: {
  n: number | undefined;
  title: string;
  url: string | null;
  publisher: string | null;
  facts: (string | null)[];
  method: string | null;
  caveat: string | null;
}) {
  return (
    <div className="flex gap-3">
      {n !== undefined && (
        <span aria-hidden="true" className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-muted text-xs font-bold tabular-nums text-muted-foreground">
          {n}
        </span>
      )}
      <div className="min-w-0 space-y-1 text-sm">
        <h3 className="font-bold text-foreground">
          {n !== undefined && <span className="sr-only">المصدر {n}: </span>}
          {url ? (
            <a href={url} target="_blank" rel="noopener noreferrer" className="text-primary underline underline-offset-2 hover:no-underline">
              {title}
            </a>
          ) : (
            title
          )}
        </h3>
        {publisher && <p className="text-muted-foreground">{publisher}</p>}
        <p className="flex flex-wrap gap-x-3 text-xs text-muted-foreground">
          {facts.filter((fact): fact is string => fact !== null).map((fact) => (
            <span key={fact}>{fact}</span>
          ))}
        </p>
        {method && <p className="text-foreground/90">{method}</p>}
        {caveat && <p className="text-xs text-muted-foreground">{caveat}</p>}
      </div>
    </div>
  );
}
