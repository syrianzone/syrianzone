import { useEffect, useState } from 'react';
import { Link } from '@inertiajs/react';
import { PageHeader, PageShell } from '@/Components/layout';
import { Button } from '@/Components/ui/button';
import { GOVERNORATES_BY_ID } from '@/Domain/geography/governorates';
import MainLayout from '@/Layouts/MainLayout';
import NightsLights, { type NightsLightsProps } from './_components/NightsLights';
import { NightsSky } from './_components/NightsSky';
import { defaultReference, updateNightsUrl } from './_lib/nightsComparison';
import { nightsTimeline } from './_lib/nights';
import { nightsCopy } from './_lib/nightsCopy';
import type { NightsMode } from './_lib/nightsMode';
import { isSkyLink, skyUrl } from './_lib/nightsSky';

/**
 * `/atlas/nights`. The bare address is the dark-sky view; a link that names a
 * month opens the lights record, which fetches its monthly maps only then.
 */
export default function AtlasNightsPage(props: Omit<NightsLightsProps, 'onSky' | 'focusTab' | 'onGovChange'>) {
  const { nights, unavailableSeries } = props;
  const [stage, setStage] = useState<{ sky: boolean; read?: boolean; gov?: string; pressed?: boolean }>({ sky: true });

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const gov = params.get('gov') ?? '';
    setStage({ sky: isSkyLink(params), read: true, gov: gov in GOVERNORATES_BY_ID ? gov : undefined });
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
    setStage({ ...stage, sky: false, pressed: true });
  }

  function openSky(gov?: string) {
    replaceUrl(skyUrl(window.location.href, { gov }));
    setStage({ sky: true, read: true, gov, pressed: true });
  }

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
              <a href={stage.sky ? '#nights-sky-method' : '#nights-more'}>
                {stage.sky ? 'المنهجية' : 'البيانات والمصادر'}
              </a>
            </Button>
          </nav>
        }
      />
      <PageShell className="sz-nights-scope pb-14">
        {stage.sky ? (
          <NightsSky nights={nights} ready={Boolean(stage.read)} gov={stage.gov} focusTab={stage.pressed} onMode={openLights} onGov={(gov) => {
            replaceUrl(skyUrl(window.location.href, { gov }));
            setStage({ sky: true, read: true, gov });
          }} />
        ) : (
          <NightsLights
            key={nights.series ?? 'vnp46a3'}
            {...props}
            unavailableSeries={unavailableSeries}
            focusTab={stage.pressed}
            onSky={openSky}
            onGovChange={(gov) => setStage((current) => current.gov === gov ? current : { ...current, gov })}
          />
        )}
      </PageShell>
    </MainLayout>
  );
}
