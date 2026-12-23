import { memo } from 'react';
import { StatusBadge } from '@/Components/brand/StatusBadge';
import { formatGregorianSyrianShort } from '@/Lib/syrian-date';
import { MILESTONES, NOT_DRAWN, OPERATORS, STATS } from '@/Domain/atlas/telecom/facts';
import { KINDS, KIND_LABELS, LINKS, STATUS } from '@/Domain/atlas/telecom/network';
import { DATASETS, REPORT_ORDER, citationAnchor, citationNumber, reportOf } from '@/Domain/atlas/telecom/sources';
import { Cite } from './Cite';

/** The country in six figures. */
export const NationalFigures = memo(function NationalFigures() {
  return (
    <dl className="grid grid-cols-2 gap-x-6 border-y border-border sm:grid-cols-3 lg:grid-cols-6">
      {STATS.map((stat) => (
        <div key={stat.label} className="flex flex-col py-4">
          <dt className="text-sm font-medium text-foreground">{stat.label}</dt>
          <dd className="order-first text-foreground">
            <span dir="ltr" className="font-display text-3xl font-bold tabular-nums">{stat.value}</span>
            {stat.unit && <span className="ms-1.5 text-sm text-muted-foreground">{stat.unit}</span>}
          </dd>
          <dd className="mt-0.5 text-xs leading-relaxed text-muted-foreground">
            {stat.note}
            <Cite sources={stat.sources} datasets={stat.datasets} />
          </dd>
        </div>
      ))}
    </dl>
  );
});

/** Every cable on the map: what is known, how sure, and when it was last reported. */
export const CableList = memo(function CableList() {
  return (
    <div className="space-y-8">
      {KINDS.map((kind) => (
        <section key={kind} aria-labelledby={`cables-${kind}`} className="grid gap-x-8 gap-y-2 lg:grid-cols-[14rem_minmax(0,1fr)]">
          <h3 id={`cables-${kind}`} className="font-display text-base font-bold text-foreground lg:pt-3">{KIND_LABELS[kind]}</h3>
          <ul className="divide-y divide-border border-y border-border">
            {LINKS.filter((link) => link.kind === kind).map((link) => (
              <li key={link.id} className="grid gap-x-6 gap-y-1 py-3 text-sm md:grid-cols-[minmax(0,1fr)_11rem]">
                <div>
                  <h4 className="font-bold text-foreground">{link.name}</h4>
                  <p className="mt-0.5 max-w-[70ch] leading-relaxed text-muted-foreground">
                    {link.facts}
                    <Cite sources={link.sources} datasets={link.datasets} />
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 md:flex-col md:items-end md:pt-0.5">
                  <StatusBadge tone={STATUS[link.status].tone}>{STATUS[link.status].label}</StatusBadge>
                  <span className="text-xs text-muted-foreground">{link.asOf ? `آخر تقرير: ${formatGregorianSyrianShort(link.asOf)}` : 'بلا تقرير حديث'}</span>
                </div>
              </li>
            ))}
          </ul>
        </section>
      ))}
      <p className="max-w-[70ch] text-sm leading-relaxed text-muted-foreground">
        {NOT_DRAWN.text}
        <Cite sources={NOT_DRAWN.sources} />
      </p>
    </div>
  );
});

export const OperatorList = memo(function OperatorList() {
  return (
    <ul className="grid gap-x-8 border-t border-border md:grid-cols-2">
      {OPERATORS.map((operator) => (
        <li key={operator.id} className="border-b border-border py-4 text-sm">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-display text-base font-bold text-foreground">{operator.name}</h3>
            <StatusBadge tone={operator.status.tone}>{operator.status.label}</StatusBadge>
          </div>
          <p className="text-xs text-muted-foreground">{operator.role}</p>
          <p className="mt-1.5 leading-relaxed text-foreground/90">
            {operator.facts}
            <Cite sources={operator.sources} />
          </p>
        </li>
      ))}
    </ul>
  );
});

export const Timeline = memo(function Timeline() {
  return (
    <ol className="divide-y divide-border border-y border-border">
      {MILESTONES.map((milestone) => (
        <li key={milestone.date} className="grid gap-x-6 py-2.5 text-sm sm:grid-cols-[9rem_minmax(0,1fr)]">
          <time dateTime={milestone.date} className="text-xs leading-6 text-muted-foreground">{formatGregorianSyrianShort(milestone.date)}</time>
          <p className="leading-6 text-foreground">
            {milestone.text}
            <Cite sources={milestone.sources} />
          </p>
        </li>
      ))}
    </ol>
  );
});

const LINK = 'text-primary underline underline-offset-2 hover:no-underline';

function Number({ n }: { n: number }) {
  return (
    <span className="mt-0.5 flex h-6 w-7 shrink-0 items-center justify-center rounded-md bg-muted text-xs font-bold tabular-nums text-muted-foreground">
      <span className="sr-only">المصدر </span>
      {n}
    </span>
  );
}

/** The datasets with their method and limits, then the reports, numbered as they are cited. */
export const TelecomSources = memo(function TelecomSources() {
  return (
    <div className="space-y-8">
      <ol className="divide-y divide-border border-y border-border">
        {DATASETS.map((dataset) => (
          <li key={dataset.id} id={citationAnchor(dataset.id)} className="flex scroll-mt-24 gap-3 py-4 text-sm">
            <Number n={citationNumber(dataset.id)} />
            <div className="min-w-0 max-w-[75ch] space-y-1">
              <h3 className="font-bold"><a href={dataset.url} target="_blank" rel="noopener noreferrer" className={LINK}>{dataset.title}</a></h3>
              <p className="text-muted-foreground">{dataset.publisher}</p>
              <p className="flex flex-wrap gap-x-3 text-xs text-muted-foreground">
                <span>الفترة: {dataset.period}</span>
                {dataset.licence && <span>الترخيص: <span dir="ltr">{dataset.licence}</span></span>}
              </p>
              <p className="text-foreground/90">{dataset.method}</p>
              {dataset.caveat && <p className="text-muted-foreground">{dataset.caveat}</p>}
            </div>
          </li>
        ))}
      </ol>
      <div>
        <h3 className="mb-3 font-display text-base font-bold text-foreground">التقارير والبيانات الرسمية</h3>
        <ol className="grid gap-x-8 gap-y-3 md:grid-cols-2">
          {REPORT_ORDER.map((id) => {
            const report = reportOf(id);
            return (
              <li key={id} id={citationAnchor(id)} className="flex scroll-mt-24 gap-3 text-sm">
                <Number n={citationNumber(id)} />
                <div className="min-w-0">
                  <a href={report.url} target="_blank" rel="noopener noreferrer" className={LINK}><bdi>{report.title}</bdi></a>
                  <p className="text-xs text-muted-foreground">
                    <bdi>{report.publisher}</bdi>، {report.yearOnly ? report.date.slice(0, 4) : formatGregorianSyrianShort(report.date)}
                  </p>
                </div>
              </li>
            );
          })}
        </ol>
      </div>
    </div>
  );
});
