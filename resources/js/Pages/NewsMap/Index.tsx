import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, usePage } from '@inertiajs/react';
import MainLayout from '@/Layouts/MainLayout';
import { PageShell } from '@/Components/layout';
import { guideTo, placeName, SYRIA, titleBefore } from '@/Domain/newsMap/places';
import { barsOf, countPerDay, pickerCounts, totalsOf, widerPeriod } from '@/Domain/newsMap/select';
import { readStory } from '@/Domain/newsMap/story';
import { stepIndex } from '@/Domain/newsMap/tales';
import { lastDays, presets } from '@/Domain/newsMap/time';
import { ministriesOf } from '@/Domain/newsMap/topics';
import type { ApiStory, Story } from '@/Domain/newsMap/types';
import { notify } from '@/Lib/notify';
import { useColorScheme } from '@/Lib/theme';
import { matchesMaxWidth } from '@/Lib/useIsMobile';
import { cn } from '@/Lib/utils';
import { canNativeShare, isShareCancelled } from '@/Lib/webShare';
import { EmptyList, FurtherNews } from './_components/ListEnds';
import { LiveButton } from './_components/LiveButton';
import { MapBar } from './_components/MapBar';
import { MarkPicker } from './_components/MarkPicker';
import { NearMeButton } from './_components/NearMeButton';
import { PeriodPicker } from './_components/PeriodPicker';
import { PlacePicker } from './_components/PlacePicker';
import { ShareMenu } from './_components/ShareMenu';
import { StageView, type Drawer } from './_components/StageView';
import { StoryBar } from './_components/StoryBar';
import { StoryList } from './_components/StoryList';
import { TopicPicker } from './_components/TopicPicker';
import { Totals } from './_components/Totals';
import { LARGE } from './_components/styles';
import { isStill } from './_lib/motion';
import { drawPicture, headlineOf, type Shape } from './_lib/picture';
import { useNewsMap, type NewsMap } from './_lib/useNewsMap';

interface NewsMapProps {
  /** The stories of the last week, newest first. */
  stories: ApiStory[];
  /** When the official channels were last read. */
  readAt: string;
  /** The first day of these stories (YYYY-MM-DD, in Damascus). */
  from: string;
}

export default function NewsMapIndex(props: NewsMapProps) {
  const { url } = usePage();
  const [initial] = useState(() => ({
    stories: props.stories.map(readStory),
    readAt: props.readAt.slice(0, 16),
    from: props.from,
    search: url.includes('?') ? url.slice(url.indexOf('?')) : '',
  }));
  const page = useNewsMap(initial);
  return (
    <MainLayout>
      <PageShell className="max-w-[87.5rem] pb-10 pt-4 lg:pt-7">
        <Header page={page} />
        <Work page={page} />
      </PageShell>
    </MainLayout>
  );
}

function Header({ page }: { page: NewsMap }) {
  const { data, view, reading, known, loading, chosen, towns } = page;
  const counts = useMemo(() => pickerCounts(loading ? [] : known, view, reading), [known, view, reading, loading]);
  const wider = useMemo(() => {
    if (chosen.length > 0 || loading) return null;
    const next = widerPeriod(data.stories, view, reading, data.loadedFrom);
    if (!next) return null;
    const { label } = presets(reading).find(({ span }) => span === next.span)!;
    return { label, count: next.count, choose: () => page.choosePeriod(lastDays(next.span, reading)) };
  }, [chosen.length, loading, data.stories, data.loadedFrom, view, reading, page]);

  return (
    <div className="mb-3.5 flex flex-wrap items-center justify-between gap-x-6 gap-y-3 lg:mb-5 lg:gap-y-3.5">
      <h1 className={cn(LARGE, 'flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[2.0625rem] leading-tight lg:text-[2.75rem]')}>
        {titleBefore(view.where)}
        <PlacePicker place={view.where} towns={towns?.list ?? null} townsFailed={page.townsFailed} onAskTowns={page.askTowns} onChoose={page.choosePlace} />
      </h1>
      <PeriodPicker period={view.period} reading={reading} perDay={() => countPerDay(data.stories, view, reading)} onChoose={page.choosePeriod} onOpenDays={data.loadAll} />
      <div className="ms-auto grid w-full grid-cols-2 gap-2 xl:w-auto xl:max-w-[25.75rem] xl:flex-[1_1_18rem]">
        <TopicPicker chosen={view.topics} counts={counts.topics} all={counts.all} shown={chosen.length} wider={wider} onToggle={page.toggleTopic} />
        <MarkPicker chosen={view.mark} counts={counts.marks} onChoose={page.chooseMark} />
      </div>
    </div>
  );
}

function Work({ page }: { page: NewsMap }) {
  const { data, view, reading, known, chosen, tales, open, loading } = page;
  const [note, setNote] = useState('');
  const work = useRef<HTMLDivElement>(null);
  /** Where the reader stood in the list before a story brought the map to the screen. */
  const stoodAt = useRef<number | null>(null);
  const share = useSharing(page, note);
  const bars = useMemo(() => barsOf(chosen, view.period, reading), [chosen, view.period, reading]);
  const totals = useMemo(() => (loading ? [] : totalsOf(known, view, reading)), [known, view, reading, loading]);

  /** Where the open story stands: among the stories of the list, or, when it is not one of them, among its own steps. */
  const place = useMemo(() => {
    if (!open) return { at: 0, count: 0, next: () => null };
    const index = chosen.findIndex((story) => tales.same(story, open));
    if (index >= 0) return { at: index, count: chosen.length, next: (by: number) => chosen[index + by] ?? null };
    const steps = tales.steps(open);
    const at = stepIndex(steps, open.link);
    return { at, count: steps.length > 1 ? steps.length : 0, next: (by: number) => steps[at + by] ?? null };
  }, [open, chosen, tales]);
  const step = useCallback((by: number) => {
    const next = place.next(by);
    if (next) page.openStory(next);
  }, [place, page]);

  /** On a phone the list lies under the map: a pressed story brings its map to the screen, and closing it goes back to the same row. */
  const close = useCallback(() => {
    page.closeStory();
    const back = stoodAt.current;
    stoodAt.current = null;
    if (back !== null) requestAnimationFrame(() => window.scrollTo(0, back));
  }, [page]);
  const toggle = useCallback((story: Story) => {
    if (open && tales.same(story, open)) {
      close();
      return;
    }
    if (matchesMaxWidth('lg') && work.current && work.current.getBoundingClientRect().top < 64) {
      if (!open) stoodAt.current = window.scrollY;
      work.current.scrollIntoView({ behavior: isStill() ? 'auto' : 'smooth' });
    }
    page.openStory(story);
  }, [open, tales, close, page]);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.ctrlKey || event.altKey || event.metaKey) return;
      if (event.target instanceof Element && event.target.closest('input,textarea,[role=dialog],[role=menu]')) return;
      if (event.key === 'ArrowLeft') step(1);
      else if (event.key === 'ArrowRight') step(-1);
      else if (event.key === 'Escape') close();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, step, close]);

  const isHome = view.where.kind === 'syria';
  const back = open
    ? { label: isHome ? 'كل سوريا' : placeName(view.where), press: close }
    : isHome ? null : { label: 'كل سوريا', press: () => page.choosePlace(SYRIA) };
  const shareMenu = <ShareMenu share={share.said} saving={share.saving} onPicture={share.save} />;
  const pages = [
    ...(view.where.kind === 'abroad' ? [guideTo(view.where.country)] : view.topics.includes('abroad') && view.topics.length < 3 ? [guideTo(null)] : []),
    ...ministriesOf(view.topics),
  ];

  return (
    <div ref={work} className="scroll-mt-19 lg:grid lg:h-[clamp(35rem,calc(100dvh-12.75rem),53.75rem)] lg:grid-cols-[23.25rem_minmax(0,1fr)] lg:gap-7">
      <StageView scene={page.scene} towns={page.towns?.onMap ?? null} back={back} onStory={page.openStory} onTown={page.chooseTown} onNote={setNote} onDrawer={share.setDrawer}>
        {open
          ? <StoryBar note={note} at={place.at} count={place.count} onStep={step} share={shareMenu} />
          : <MapBar period={view.period} reading={reading} moment={page.moment} bars={bars} loading={loading} onMoment={page.setMoment} nearMe={<NearMeButton onPlace={page.choosePlace} />} share={shareMenu} />}
      </StageView>
      <section aria-label="الأخبار" className="mt-3.5 flex min-h-0 flex-col lg:mt-0">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <LiveButton live={data.live} readAt={reading.readAt} />
        </div>
        <Totals totals={totals} chosen={view.total} onChoose={page.chooseTotal} />
        {pages.length > 0 && (
          <nav aria-label="صفحات عن هذه المجالات" className="mb-1.5 flex flex-wrap gap-x-4">
            {pages.map(({ href, label }) => <Link key={href} href={href} className="inline-flex min-h-11 items-center font-semibold text-primary underline underline-offset-4 hover:no-underline">{label}</Link>)}
          </nav>
        )}
        <StoryList
          stories={chosen}
          limit={page.limit}
          open={open}
          tales={tales}
          where={view.where}
          reading={reading}
          empty={<EmptyList page={page} />}
          further={<FurtherNews page={page} />}
          onToggle={toggle}
          onStep={(link) => page.openStory({ link })}
          onMore={page.showMore}
        />
      </section>
    </div>
  );
}

/** What is on the screen, in words, as an address and as a picture. */
function useSharing(page: NewsMap, note: string) {
  const { view, reading, chosen, open, address } = page;
  const scheme = useColorScheme();
  const drawer = useRef<Drawer | null>(null);
  const [saving, setSaving] = useState(false);
  const subject = { view, reading, stories: chosen, open, note };

  const said = () => {
    const { title, when } = headlineOf(subject);
    return { text: open ? title : `${title}، ${when}`, url: `${window.location.origin}${window.location.pathname}${address}` };
  };
  const save = async (shape: Shape) => {
    if (saving) return;
    setSaving(true);
    try {
      if (!drawer.current) throw new Error('the map has not loaded');
      const file = await drawPicture(shape, subject, scheme, drawer.current);
      if (matchesMaxWidth('lg') && canNativeShare({ files: [file] })) {
        await navigator.share({ files: [file] });
      } else {
        const link = document.createElement('a');
        link.href = URL.createObjectURL(file);
        link.download = file.name;
        link.click();
        setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
        notify.success('حُفظت الصورة');
      }
    } catch (error) {
      if (!isShareCancelled(error)) {
        console.error('[news map] picture', error);
        notify.error('تعذّر حفظ الصورة. حاول مرة أخرى');
      }
    } finally {
      setSaving(false);
    }
  };
  const setDrawer = useCallback((draw: Drawer | null) => { drawer.current = draw; }, []);
  return { said, save, saving, setDrawer };
}
