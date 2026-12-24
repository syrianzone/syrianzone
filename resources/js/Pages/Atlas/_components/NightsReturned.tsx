import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, router } from '@inertiajs/react';
import { ChevronDown, Copy } from 'lucide-react';
import { Button } from '@/Components/ui/button';
import { periodAr } from '@/Domain/atlas/datasets';
import { lightLine, TOWNS_PAGE, type Town } from '@/Domain/atlas/towns';
import { GOVERNORATES_BY_ID } from '@/Domain/geography/governorates';
import { copyText } from '@/Lib/copy';
import { fillNightsCopy, nightsCopy } from '../_lib/nightsCopy';
import { backAt, NEWEST_RETURN, RETURN_MONTHS, returnedHeadline, returnedMonth, returnedNews, returnedPeople, returnedUrl } from '../_lib/nightsReturned';
import { LAST_DARK, TOWN_NIGHTS } from '../_lib/townLights';
import { useReturnedLights } from '../_lib/useReturnedLights';
import { NightsStage, type NightsStageProps } from './NightsStage';
import { TownMapPane } from './towns/TownMapPane';
import { TownSources } from './towns/TownSources';
import { TownTimeline } from './towns/TownTimeline';

const ROW = 'flex min-h-11 w-full items-center justify-between gap-3 rounded-md px-2.5 text-start text-sm text-foreground hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:min-h-9';
/** The towns a governorate lists before it is asked for all of them. */
const FIRST = 9;

const townHref = (town: Town) => `/atlas/my-town?t=${town.code}`;
const visitTown = (town: Town) => router.visit(townHref(town));
const lightOf = (town: Town) => lightLine(town, null, null)?.text;

/** The towns whose light came back after years of dark: where they are, and in which month each one did. */
export function NightsReturned({ gov, onGov, ...stage }: Pick<NightsStageProps, 'gov' | 'onGov' | 'onMode' | 'focusTab'>) {
  const { containerRef, scene, relit, step, playing, failed, loading, retry, play, pause, goTo } = useReturnedLights(gov);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const [marked, setMarked] = useState<Town | null>(null);
  /** The month in which a governorate was chosen away from the answer, which is then told. */
  const [told, setTold] = useState<number | null>(null);
  const place = gov && GOVERNORATES_BY_ID[gov]?.nameAr;
  const back = useMemo(() => backAt(relit, step, gov), [relit, step, gov]);
  const headline = returnedHeadline(back.length, step, place);
  const bars = useMemo(() => RETURN_MONTHS.map((ym, i) => {
    const count = backAt(relit, i, gov).length;
    return { label: ym.endsWith('-01') ? ym.slice(0, 4) : '', name: returnedMonth(i, count), value: count };
  }), [relit, gov]);
  const answers = useCallback((town: Town) => town.population > 0 && town.relit !== null && town.relit.monthsAfter <= step, [step]);

  // The row that was pressed is gone: the reader goes on from the new answer.
  const pressed = useRef(false);
  useEffect(() => {
    if (pressed.current) headingRef.current?.focus();
    pressed.current = false;
  }, [gov]);
  const choose = (id?: string) => {
    setTold(step);
    onGov(id);
  };

  return (
    <>
      <NightsStage {...stage} mode="returned" gov={gov} onGov={choose}
        tools={(
          <Button type="button" variant="ghost" size="sm" className="min-h-11 sm:min-h-9"
            onClick={() => void copyText(returnedUrl(`${window.location.origin}/atlas/nights`, { gov, step }))}>
            <Copy className="size-3.5" aria-hidden="true" />{nightsCopy.copyLink}
          </Button>
        )}
        map={(
          <div className="-m-3 flex flex-col sm:-m-4 lg:min-h-[600px]">
            <TownMapPane containerRef={containerRef} scene={scene} town={null} ringed={marked} when={failed ? '' : periodAr(RETURN_MONTHS[step])}
              legend={!failed && backAt(relit, step).length > 0} news={returnedNews(back, step)} answers={answers} describe={lightOf} hrefOf={townHref} onPick={visitTown}
              onHome={() => gov ? choose(undefined) : scene?.home(true)}>
              {failed && (
                <div role="alert" className="absolute inset-x-[18px] bottom-3 flex flex-wrap items-center justify-between gap-3 rounded-[10px] border border-nights-land-line bg-nights-surface p-3 text-[15px]">
                  {failed === 'towns' ? nightsCopy.returnedTownsError : nightsCopy.returnedMapError}
                  <Button size="sm" variant="secondary" onClick={retry}>{nightsCopy.retry}</Button>
                </div>
              )}
            </TownMapPane>
            <TownTimeline bars={bars} step={step} playing={playing} disabled={relit.length === 0} playable={scene !== null} playLabel={nightsCopy.returnedPlay} onPlay={play} onPause={pause} onStep={goTo} />
          </div>
        )}
        side={failed === 'towns' ? undefined : loading ? (
          <p role="status" className="text-sm text-muted-foreground">{nightsCopy.returnedLoading}</p>
        ) : (
          <>
            <section aria-labelledby="nights-returned-answer">
              <h2 id="nights-returned-answer" ref={headingRef} tabIndex={-1} className="scroll-mt-24 text-balance font-display text-2xl font-bold leading-snug text-foreground focus-visible:outline-none">
                {headline}
              </h2>
              {(back.length > 0 || !gov) && <p className={`mt-1.5 text-muted-foreground ${back.length > 0 ? '' : 'invisible'}`}>{returnedPeople(back)}</p>}
              <p role="status" className="sr-only">{told === step && headline}</p>
            </section>
            {gov
              ? <TownRows key={gov} towns={back} onMark={setMarked} />
              : <GovernorateRows relit={relit} step={step} onPick={(id) => {
                pressed.current = true;
                setTold(null);
                onGov(id);
              }} />}
            <p className="text-xs leading-relaxed text-muted-foreground">{nightsCopy.notHours}</p>
          </>
        )} />
      <details id="nights-returned-method" className="group mt-8 scroll-mt-24 border-y border-border">
        <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 py-3 font-semibold text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-details-marker]:hidden">
          {nightsCopy.returnedMethodTitle}
          <ChevronDown aria-hidden="true" className="size-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180" />
        </summary>
        <div className="max-w-prose space-y-2 pb-4 text-sm leading-relaxed text-muted-foreground">
          <p>{fillNightsCopy(nightsCopy.returnedMethodRule, { since: periodAr(TOWNS_PAGE.since) })}</p>
          <p>{nightsCopy.returnedMethodMonth}</p>
          <p>{nightsCopy.returnedMethodCell}</p>
          <p>{fillNightsCopy(nightsCopy.returnedMethodMap, { from: periodAr(TOWN_NIGHTS[LAST_DARK]), to: periodAr(RETURN_MONTHS[NEWEST_RETURN]) })}</p>
        </div>
      </details>
      <TownSources people="السكان" />
    </>
  );
}

/** How many towns each governorate got back, in one order for every month so that no row jumps while it plays. */
function GovernorateRows({ relit, step, onPick }: { relit: Town[]; step: number; onPick: (id: string) => void }) {
  const totals = useMemo(() => {
    const counts = new Map<string, number>();
    for (const { governorateId } of relit) counts.set(governorateId, (counts.get(governorateId) ?? 0) + 1);
    return [...counts].sort((a, b) => b[1] - a[1]);
  }, [relit]);
  return (
    <ul aria-label={nightsCopy.returnedGovernorates} className="max-sm:space-y-0.5">
      {totals.map(([id]) => {
        const count = backAt(relit, step, id).length;
        return (
          <li key={id}>
            <button type="button" className={`relative isolate overflow-hidden ${ROW}`} onClick={() => onPick(id)}>
              <span aria-hidden="true" className="absolute inset-y-0 start-0 -z-10 rounded-md" style={{ inlineSize: `${(count / totals[0][1]) * 100}%`, backgroundColor: 'hsl(var(--nights-all) / 0.3)' }} />
              {GOVERNORATES_BY_ID[id].nameAr}
              <b className="tabular-nums">{count}</b>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

/** A governorate's towns, largest first; the one that is pointed at has its light ringed on the map. */
function TownRows({ towns, onMark }: { towns: Town[]; onMark: (town: Town | null) => void }) {
  const [all, setAll] = useState(false);
  const listRef = useRef<HTMLUListElement>(null);
  useEffect(() => () => onMark(null), [onMark]);
  // The button is gone: the reader goes on from the first town it added.
  useEffect(() => {
    if (all) listRef.current?.querySelectorAll('a')[FIRST]?.focus();
  }, [all]);
  if (towns.length === 0) return null;
  return (
    <div>
      <ul ref={listRef} aria-label={nightsCopy.returnedTowns} className="space-y-0.5 lg:max-h-[26rem] lg:overflow-y-auto">
        {(all ? towns : towns.slice(0, FIRST)).map((town) => (
          <li key={town.code}>
            <Link href={townHref(town)} className={ROW} onMouseEnter={() => onMark(town)} onMouseLeave={() => onMark(null)} onFocus={(event) => event.currentTarget.matches(':focus-visible') && onMark(town)} onBlur={() => onMark(null)}>
              <bdi className="font-semibold">{town.name}</bdi>
              <span className="shrink-0 text-muted-foreground">{town.relit && periodAr(town.relit.ym)}</span>
            </Link>
          </li>
        ))}
      </ul>
      {!all && towns.length > FIRST && (
        <Button type="button" variant="outline" size="sm" className="mt-2 min-h-11 w-full sm:min-h-9" onClick={() => setAll(true)}>
          {fillNightsCopy(nightsCopy.returnedAll, { count: towns.length })}
        </Button>
      )}
    </div>
  );
}
