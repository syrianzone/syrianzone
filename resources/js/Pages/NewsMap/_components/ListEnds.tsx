import { Loader2 } from 'lucide-react';
import type { ReactNode } from 'react';
import { Button } from '@/Components/ui/button';
import { GOVERNORATES_BY_ID } from '@/Domain/geography/governorates';
import { inPlace, type Where } from '@/Domain/newsMap/places';
import { countrywide, inGovernorate, nearestStory, widerPeriod } from '@/Domain/newsMap/select';
import { dayText, lastDays, periodText, presetOf, presets, yearOf } from '@/Domain/newsMap/time';
import { topicsText } from '@/Domain/newsMap/topics';
import { formatNumber } from '@/Lib/number';
import type { NewsMap } from '../_lib/useNewsMap';

const CHOICE = 'min-h-11 rounded-xl px-4 text-base font-semibold';
const Value = ({ children }: { children: ReactNode }) => <span className="font-bold text-warning">{children}</span>;

/** «خلال آخر 24 ساعة», «يوم 9 أيار», «من 1 إلى 9 أيار», «منذ النصر» */
function during({ view, reading }: NewsMap): string {
  const { period } = view;
  if (period.rolling) return 'خلال آخر 24 ساعة';
  if (period.span === 1) return `يوم ${dayText(period.end - 1, reading)}`;
  const preset = presetOf(period, reading);
  if (!preset) return `${yearOf(period, reading) === null ? 'من' : 'خلال'} ${periodText(period, reading)}`;
  return period.span === reading.days ? 'منذ النصر' : `خلال ${preset.label}`;
}

/** Nothing announced here in this time: says so, and offers the next longer time that has something, or the closest story. */
export function EmptyList({ page }: { page: NewsMap }) {
  const { data, view, reading, known, loading } = page;
  if (loading) {
    if (!data.failed) return <p role="status" className="flex items-center gap-2.5"><Loader2 aria-hidden="true" className="size-5 motion-safe:animate-spin" />يحمّل الأخبار…</p>;
    return (
      <>
        <p role="alert" className="mb-3">تعذّر تحميل الأخبار</p>
        <Button variant="outline" onClick={data.loadAll} className={CHOICE}>أعد المحاولة</Button>
      </>
    );
  }
  const wider = widerPeriod(data.stories, view, reading, data.loadedFrom);
  const nearest = wider ? null : nearestStory(known, view);
  return (
    <>
      <p className="mb-3">{view.topics.length > 0 && `${topicsText(view.topics)}: `}لا تغيّر معلن {inPlace(view.where)} {during(page)}</p>
      {wider && (
        <Button variant="outline" onClick={() => page.choosePeriod(lastDays(wider.span, reading))} className={CHOICE}>
          {presets(reading).find(({ span }) => span === wider.span)!.label} <Value>{formatNumber(wider.count)}</Value>
        </Button>
      )}
      {nearest && (
        <Button variant="outline" onClick={() => page.openStory(nearest.story)} className={CHOICE}>
          الأقرب: {nearest.story.places[0].name} <Value>{Math.round(nearest.km)} كم</Value>
        </Button>
      )}
    </>
  );
}

/** From a town to its whole governorate, and to what was announced for all of Syria in the same time. */
export function FurtherNews({ page }: { page: NewsMap }) {
  const { view, reading, known, loading } = page;
  if (loading || (view.where.kind !== 'town' && view.where.kind !== 'governorate')) return null;
  const everywhere = countrywide(known, view, reading);
  const around = inGovernorate(known, view, reading);
  const governorate = view.where.kind === 'town' ? view.where.governorate : null;
  return (
    <>
      {governorate && around > 0 && (
        <Row label={`محافظة ${GOVERNORATES_BY_ID[governorate].nameAr}`} count={around} onClick={() => page.choosePlace({ kind: 'governorate', id: governorate } satisfies Where)} />
      )}
      {everywhere.length > 0 && <Row label="إعلانات لكل سوريا" count={everywhere.length} onClick={() => page.addStories(everywhere)} />}
    </>
  );
}

const Row = ({ label, count, onClick }: { label: string; count: number; onClick: () => void }) => (
  <li className="px-3 py-2">
    <Button variant="outline" onClick={onClick} className="min-h-11 w-full rounded-xl text-base font-semibold">{label} <Value>{formatNumber(count)}</Value></Button>
  </li>
);
