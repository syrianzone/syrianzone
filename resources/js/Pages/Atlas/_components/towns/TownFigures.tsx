import type { Ref } from 'react';
import { Share2 } from 'lucide-react';
import { periodAr } from '@/Domain/atlas/datasets';
import { lightLine, peopleText, returnedTo, TOWNS_PAGE, type Town } from '@/Domain/atlas/towns';

/** Who lives in the town now, who came back, and what its light says. `light` is null until its nights are read. */
export function TownFigures({ town, light, headingRef, onShare }: {
  town: Town;
  light: { before: number | null; now: number | null } | null;
  headingRef: Ref<HTMLHeadingElement>;
  /** Absent until the town's nights are ready to be drawn on the picture. */
  onShare?: () => void;
}) {
  const back = returnedTo(town);
  const line = lightLine(town, light?.before ?? null, light?.now ?? null);
  const residents = `يسكنها اليوم ${town.population < 10 ? '' : 'نحو '}${peopleText(town.population)}`;
  const parts = [
    { label: 'عادوا من النزوح', count: town.fromDisplacement, color: 'bg-nights-accent' },
    { label: 'عادوا من الخارج', count: town.fromAbroad, color: 'bg-[hsl(var(--nights-ramp-3))]' },
    { label: 'نازحون يقيمون فيها', count: town.displacedHere, color: 'bg-[hsl(var(--nights-occasional))]' },
    { label: 'بقية السكان', count: town.population - back - town.displacedHere, color: 'bg-nights-land-line' },
  ].filter((part) => part.count > 0);

  return (
    <div className="flex flex-1 flex-col">
      <h2 ref={headingRef} tabIndex={-1} className="font-display text-[42px] font-extrabold leading-[1.1] text-balance focus:outline-none lg:text-[50px]"><bdi>{town.name}</bdi></h2>
      <p className="mt-1.5 text-[15px] text-nights-muted">{town.place}</p>
      {line && (
        <p className={`mt-5 text-[22px] font-bold leading-normal text-balance lg:text-2xl ${line.good ? 'text-nights-accent' : ''}`}>{line.text}</p>
      )}
      <p className="mt-3.5 text-[19px] leading-[1.75] text-pretty">
        {town.population === 0 ? (
          `لم يُسجَّل فيها سكان في ${periodAr(TOWNS_PAGE.reference_period)}.`
        ) : back === 0 ? (
          `${residents}، ولم تُسجَّل عودة إليها.`
        ) : back === town.population ? (
          `${residents}، كلهم عادوا منذ ${periodAr(TOWNS_PAGE.since)}.`
        ) : (
          <>
            {residents}، منهم <b className="font-bold text-nights-accent">{peopleText(back)}</b> عادوا منذ {periodAr(TOWNS_PAGE.since)}.
          </>
        )}
        {back > 0 && (town.thisYear > 0 ? ` عاد ${peopleText(town.thisYear)} منهم في ${TOWNS_PAGE.year}.` : ` ولم تُسجَّل عودة في ${TOWNS_PAGE.year}.`)}
      </p>
      {(back > 0 || town.displacedHere > 0) && (
        <>
          <div aria-hidden="true" className="mt-5 flex h-3 gap-[3px]">
            {parts.map((part) => <i key={part.label} className={`min-w-[3px] rounded-[3px] ${part.color}`} style={{ flex: part.count }} />)}
          </div>
          <dl className="mt-4 grid gap-2 text-base">
            {parts.map((part) => (
              <div key={part.label} className="flex items-center gap-2.5">
                <i aria-hidden="true" className={`size-3 rounded-[3px] ${part.color}`} />
                <dt className="flex-1">{part.label}</dt>
                <dd className="font-bold tabular-nums">{peopleText(part.count)}</dd>
              </div>
            ))}
          </dl>
        </>
      )}
      <button
        type="button"
        onClick={onShare}
        disabled={!onShare}
        className="mt-6 flex min-h-12 w-full items-center justify-center gap-2.5 rounded-[10px] border border-nights-land-line px-5 text-base font-semibold hover:bg-nights-raised focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-nights-accent disabled:opacity-60"
      >
        <Share2 aria-hidden="true" className="size-5 shrink-0" />
        <span>شارك <bdi>{town.name}</bdi></span>
      </button>
    </div>
  );
}
