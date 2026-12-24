import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { PageBreadcrumbs, PageShell } from '@/Components/layout';
import { Button } from '@/Components/ui/button';
import { periodAr } from '@/Domain/atlas/datasets';
import { TOWNS_PAGE, lightLine, townPost, type Town } from '@/Domain/atlas/towns';
import MainLayout from '@/Layouts/MainLayout';
import { TownBelow } from './_components/towns/TownBelow';
import { TownFigures } from './_components/towns/TownFigures';
import { TownSearch } from './_components/towns/TownSearch';
import { TownMapPane } from './_components/towns/TownMapPane';
import { TownTimeline } from './_components/towns/TownTimeline';
import { YearsPrompt } from './_components/towns/YearsPrompt';
import { useTownMap } from './_lib/useTownMap';

const ShareImageDialog = lazy(() => import('@/Components/share/ShareImageDialog'));
const NAME = 'بلدتي اليوم';

/**
 * `/atlas/my-town`: a town's answer to two questions, who came back to it and
 * whether its night light did, on a map of the night light
 * (docs/modules/atlas-my-town.md).
 */
export default function AtlasMyTownPage() {
  const { containerRef, towns, town, light: years, scene, status, failed, asking, open, ready, retry, home, play, decline, pause, goTo } = useTownMap();
  const stageRef = useRef<HTMLElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const [sharing, setSharing] = useState(false);

  useEffect(() => {
    if (town) headingRef.current?.focus({ preventScroll: true });
    else setSharing(false);
  }, [town]);

  const compared = useMemo(() => years && { before: years[0], now: years[years.length - 1] }, [years]);
  const line = town && compared && lightLine(town, compared.before, compared.now);
  const renderPicture = useCallback(async () => {
    if (!town || !towns || !stageRef.current) throw new Error('No town to draw.');
    const { drawTownPicture } = await import('./_lib/townShare');
    return drawTownPicture(town, towns, compared, stageRef.current, `my-town-${town.code}.png`);
  }, [town, towns, compared]);

  // From the lists under the stage: the answer is above.
  const openAbove = useCallback((next: Town) => {
    open(next);
    window.scrollTo({ top: 0, behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  }, [open]);

  // The open town's own light, or the country's.
  const bars = TOWNS_PAGE.lights.nights.map(({ ym, mean }, i) => ({ label: ym.slice(0, 4), name: periodAr(ym), value: years ? years[i] : mean }));

  return (
    <MainLayout>
      <PageShell className="pb-14 pt-4 max-md:px-3">
        <PageBreadcrumbs items={[{ label: 'أطلس سوريا', href: '/atlas' }, { label: NAME }]} className="mb-3" />
        <section
          ref={stageRef}
          aria-label={NAME}
          className="sz-nights-stage grid min-w-0 overflow-hidden rounded-2xl bg-nights-bg text-nights-ink lg:min-h-[640px] lg:grid-cols-[minmax(0,372px)_minmax(0,1fr)]"
        >
          <div className="contents lg:flex lg:flex-col lg:px-8 lg:pb-8 lg:pt-9">
            <div className="order-1 px-[18px] pt-[22px] lg:p-0">
              <h1 className="mb-3.5 font-display text-4xl font-extrabold leading-[1.1] lg:mb-5 lg:text-[46px]">{NAME}</h1>
              <TownSearch towns={towns} open={town !== null} onPick={open} />
            </div>
            <div className="order-3 flex flex-col px-[18px] pb-6 pt-1 lg:flex-1 lg:p-0 lg:pt-8">
              {town ? (
                <TownFigures town={town} light={compared} headingRef={headingRef} onShare={compared ? () => setSharing(true) : undefined} />
              ) : (
                <div className="mt-auto space-y-1 text-[17px] leading-[1.75] text-pretty lg:text-lg">
                  <p>عاد نحو <b className="text-nights-accent">{(TOWNS_PAGE.returned / 1e6).toFixed(1)} مليون</b> إلى بلداتهم منذ {periodAr(TOWNS_PAGE.since)}.</p>
                  <p className={status.relit < 10 ? 'invisible' : undefined}>وعاد الضوء إلى نحو <b className="tabular-nums text-nights-accent">{Math.floor(status.relit / 10) * 10}</b> بلدة وقرية بعد سنوات من العتمة.</p>
                </div>
              )}
            </div>
          </div>

          <div className="order-2 flex min-w-0 flex-col">
            <TownMapPane containerRef={containerRef} scene={scene} town={town} when={failed ? '' : status.when} legend={!failed && status.relit >= 10} onPick={open} onHome={home}>
              {failed && (
                <div role="alert" className="absolute inset-x-[18px] bottom-3 flex flex-wrap items-center justify-between gap-3 rounded-[10px] border border-nights-land-line bg-nights-surface p-3 text-[15px]">
                  {failed === 'towns' ? 'تعذّر تحميل البلدات. تحقّق من الاتصال وأعد المحاولة.' : 'تعذّر عرض الخريطة. البحث والأرقام تعمل.'}
                  <Button size="sm" variant="secondary" onClick={retry}>إعادة المحاولة</Button>
                </div>
              )}
              {town && asking && <YearsPrompt from={bars[0].label} onPlay={play} onClose={decline} />}
            </TownMapPane>
            <TownTimeline bars={bars} step={status.step} playing={status.playing} disabled={!ready} onPlay={play} onPause={pause} onStep={goTo} />
          </div>
        </section>

        {town && towns && <TownBelow town={town} towns={towns} light={compared} onPick={openAbove} />}
        <p className="mt-7 text-sm leading-[1.8] text-muted-foreground [&_a]:underline [&_a]:underline-offset-[3px]">
          العائدون: تقديرات <a href="https://data.humdata.org/dataset/syrian-arab-republic-displacement-data-iom-dtm">المنظمة الدولية للهجرة</a>، {periodAr(TOWNS_PAGE.reference_period)}. الضوء: <a href="https://doi.org/10.5067/VIIRS/VNP46A3.002">NASA Black Marble</a>. أسماء البلدات: <a href="https://data.humdata.org/dataset/syrian-arab-republic-pop-places">أوتشا</a>. الطرق: <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> و<a href="https://carto.com/attributions">CARTO</a>.
        </p>
      </PageShell>

      {town && compared && sharing && (
        <Suspense fallback={null}>
          <ShareImageDialog
            open
            onOpenChange={setSharing}
            title={`صورة ${town.name}`}
            filename={`my-town-${town.code}.png`}
            shareTitle={`${town.name} اليوم`}
            shareText={townPost(town, line?.good ? line.text : null)}
            renderImage={renderPicture}
            allowThemeToggle={false}
            allowPostOnX
            analyticsModule="my-town"
          />
        </Suspense>
      )}
    </MainLayout>
  );
}
