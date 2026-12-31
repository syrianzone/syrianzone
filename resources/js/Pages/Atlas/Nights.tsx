import { useEffect, useState } from 'react';
import { Link } from '@inertiajs/react';
import { PageHeader, PageShell } from '@/Components/layout';
import { Button } from '@/Components/ui/button';
import { GOVERNORATES_BY_ID } from '@/Domain/geography/governorates';
import MainLayout from '@/Layouts/MainLayout';
import NightsLights, { type NightsLightsProps } from './_components/NightsLights';
import { NightsReturned } from './_components/NightsReturned';
import { NightsSky } from './_components/NightsSky';
import { defaultReference, updateNightsUrl } from './_lib/nightsComparison';
import { nightsTimeline } from './_lib/nights';
import { nightsCopy } from './_lib/nightsCopy';
import type { NightsMode } from './_lib/nightsMode';
import { isReturnedLink, returnedStep, returnedUrl } from './_lib/nightsReturned';
import { isSkyLink, skyUrl } from './_lib/nightsSky';

type View = 'sky' | 'lights' | 'returned';
/** Where each view explains itself. */
const METHOD: Record<View, { href: string; label: string }> = {
  sky: { href: '#nights-sky-method', label: 'المنهجية' },
  lights: { href: '#nights-more', label: 'البيانات والمصادر' },
  returned: { href: '#nights-returned-method', label: 'المنهجية' },
};

/**
 * `/atlas/nights`. The bare address is the dark-sky view and `?view=returned`
 * the lights that came back; a link that names a month opens the lights
 * record, which fetches its monthly maps only then.
 */
export default function AtlasNightsPage(props: Omit<NightsLightsProps, 'onLeave' | 'focusTab' | 'onGovChange'>) {
  const { nights, unavailableSeries } = props;
  const [stage, setStage] = useState<{ view: View; read?: boolean; gov?: string; pressed?: boolean }>({ view: 'sky' });

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const gov = params.get('gov') ?? '';
    const view = isReturnedLink(params) ? 'returned' : isSkyLink(params) ? 'sky' : 'lights';
    setStage({ view, read: true, gov: gov in GOVERNORATES_BY_ID ? gov : undefined });
  }, []);

  function replaceUrl(url: string) {
    window.history.replaceState(window.history.state, '', url);
  }

  // The lights record restores itself from the address, so the tab writes one.
  function openLights(mode: NightsMode) {
    const entries = nightsTimeline(nights.months);
    const newest = entries.at(-1);
    const base = mode === 'change' && newest ? defaultReference(entries, newest) : undefined;
    const bare = skyUrl(window.location.href, {});
    replaceUrl(updateNightsUrl(bare, {
      month: newest?.month.ym, base: base?.month.ym, view: base ? 'swipe' : 'single', split: 50, gov: stage.gov,
    }));
    setStage({ ...stage, view: 'lights', pressed: true });
  }

  function open(view: 'sky' | 'returned', gov?: string) {
    if (view === stage.view) return;
    replaceUrl((view === 'sky' ? skyUrl : returnedUrl)(window.location.href, { gov }));
    setStage({ view, read: true, gov, pressed: true });
  }

  const onMode = (mode: NightsMode) => mode === 'sky' || mode === 'returned' ? open(mode, stage.gov) : openLights(mode);

  return (
    <MainLayout>
      <PageHeader
        title={nights.title_ar}
        description={nightsCopy.pageLead}
        breadcrumbs={[{ label: 'أطلس سوريا', href: '/atlas' }, { label: nights.title_ar }]}
        actions={
          <nav aria-label="أقسام الأطلس" className="flex flex-wrap gap-x-1">
            <Button asChild variant="ghost" size="sm">
              <Link href={stage.gov ? `/atlas?f=${stage.gov}&u=gov%3A${stage.gov}` : '/atlas'}>أطلس سوريا</Link>
            </Button>
            <Button asChild variant="ghost" size="sm">
              <Link href={stage.gov ? `/atlas/telecom?f=${stage.gov}` : '/atlas/telecom'}>خريطة الاتصالات</Link>
            </Button>
            <Button asChild variant="ghost" size="sm">
              <Link href={stage.gov ? `/atlas/vegetation?f=${stage.gov}` : '/atlas/vegetation'}>الغطاء النباتي</Link>
            </Button>
            <Button asChild variant="ghost" size="sm">
              <Link href="/atlas/my-town">بلدتي اليوم</Link>
            </Button>
            <Button asChild variant="ghost" size="sm">
              <a href={METHOD[stage.view].href}>{METHOD[stage.view].label}</a>
            </Button>
          </nav>
        }
      />
      <PageShell className="sz-nights-scope pb-14">
        {stage.view === 'sky' ? (
          <NightsSky nights={nights} ready={Boolean(stage.read)} gov={stage.gov} focusTab={stage.pressed} onMode={onMode} onGov={(gov) => {
            replaceUrl(skyUrl(window.location.href, { gov }));
            setStage({ view: 'sky', read: true, gov });
          }} />
        ) : stage.view === 'returned' ? (
          <NightsReturned gov={stage.gov} focusTab={stage.pressed} onMode={onMode} onGov={(gov) => {
            // The month stays the one in the address: while the months play it is not written.
            const step = returnedStep(new URLSearchParams(window.location.search));
            replaceUrl(returnedUrl(window.location.href, { gov, step }));
            setStage({ view: 'returned', gov });
          }} />
        ) : (
          <NightsLights
            key={nights.series ?? 'vnp46a3'}
            {...props}
            unavailableSeries={unavailableSeries}
            focusTab={stage.pressed}
            onLeave={open}
            onGovChange={(gov) => setStage((current) => current.gov === gov ? current : { ...current, gov })}
          />
        )}
      </PageShell>
    </MainLayout>
  );
}
