import { useEffect, useState, type RefObject } from 'react';
import { Button } from '@/Components/ui/button';
import BrandShareFrame from '@/Components/share/BrandShareFrame';
import ShareImageDialog from '@/Components/share/ShareImageDialog';
import { copyText } from '@/Lib/copy';
import { SYRIAN_MONTHS_AR } from '@/Lib/syrian-date';
import { formatNumber } from '@/Lib/number';
import type { Box } from '../_lib/geometry';
import { LIT_THRESHOLD, monthName, type NightsManifest, type NightsMonth } from '../_lib/nights';
import { nightsShareUrl, shareNightsParams, type compareNights, type NightsSelection } from '../_lib/nightsComparison';
import type { NightsReading } from '../_lib/nightsPlaces';
import { NIGHT_CLASS_LABELS, NIGHT_LEGEND_ORDER, NightsClassSwatch } from './NightsComparison';
import { recurrenceLegend } from '../_lib/nightsRecurrence';
import { nightsYearSpan, type NightsRecurrenceReading } from './NightsRecurrence';
import { NightsRadianceLegend } from './NightsRadianceLegend';

export interface NightsShareSnapshot {
  selection: NightsSelection;
  month: NightsMonth;
  base?: NightsMonth;
  place?: string;
  crop: Box;
  nameLimit: number;
  isolated: boolean;
  origin: string;
}

export function NightsShare({ snapshot, manifest, codes, reference, offsets, comparison, recurrence, recurringCells, selectedReading, baseReading,
  dataError, onRetryData, onClose, trigger }: {
  snapshot: NightsShareSnapshot;
  manifest: NightsManifest;
  codes?: Uint8Array;
  reference?: Uint8Array;
  offsets?: readonly number[];
  comparison?: ReturnType<typeof compareNights>;
  recurrence?: NightsRecurrenceReading;
  recurringCells?: Uint8Array;
  selectedReading?: NightsReading;
  baseReading?: NightsReading;
  dataError: boolean;
  onRetryData: () => void;
  onClose: () => void;
  trigger: RefObject<HTMLButtonElement | null>;
}) {
  const { selection, crop, nameLimit, place, month, base } = snapshot;
  const [attempt, setAttempt] = useState(0);
  const [painted, setPainted] = useState<{ key: string; src?: string }>();
  const [styleNode, setStyleNode] = useState<HTMLDivElement | null>(null);
  const revision = JSON.stringify([manifest.version, manifest.generated_at, manifest.grid.packed_sha256,
    shareNightsParams(selection).toString(), crop, nameLimit, comparison?.exact, recurrence?.exact]);
  const key = `${revision}.${attempt}`;
  const src = painted?.key === key ? painted.src : undefined;
  const change = selection.view === 'change';
  const swipe = selection.view === 'swipe';
  const grouped = selection.view === 'recurrence';
  const frame = grouped ? recurringCells : change ? comparison?.cells : codes;
  const readyToPaint = Boolean(offsets && frame && (!swipe || reference));
  const status = dataError || (painted?.key === key && !src) ? 'error' : src ? 'ready' : 'loading';
  const url = nightsShareUrl(snapshot.origin, selection);
  const title = manifest.title_ar;
  const units = manifest.source.units;

  useEffect(() => {
    if (!readyToPaint || !frame || !offsets || !styleNode || dataError) return;
    const style = getComputedStyle(styleNode);
    let active = true;
    let raf: number;
    async function prepare(codes: Uint8Array, mask: readonly number[]) {
      try {
        const { paintNightsShareMap } = await import('../_lib/nightsShareMap');
        await document.fonts.load('500 16px "IBM Plex Sans Arabic"', 'سوريا في الليل');
        await document.fonts.ready;
        if (!active) return;
        const src = paintNightsShareMap({ manifest, selection, crop, codes, reference: swipe ? reference : undefined, offsets: mask, nameLimit, style });
        const image = new Image();
        image.src = src;
        await image.decode();
        if (active) raf = requestAnimationFrame(() => { raf = requestAnimationFrame(() => setPainted({ key, src })); });
      } catch {
        if (active) setPainted({ key });
      }
    }
    void prepare(frame, offsets);
    return () => {
      active = false;
      cancelAnimationFrame(raf);
    };
  }, [crop, dataError, frame, key, manifest, nameLimit, offsets, readyToPaint, reference, selection, styleNode, swipe]);

  function mean(reading?: NightsReading) {
    return reading?.mean == null ? 'لا تتوفر قراءة' : <bdi dir="ltr">{formatNumber(reading.mean, base || place ? 4 : 2)} {units}</bdi>;
  }

  return (
    <ShareImageDialog
      open onOpenChange={(open) => { if (!open) onClose(); }}
      onCloseAutoFocus={(event) => {
        event.preventDefault();
        trigger.current?.focus();
      }}
      title="مشاركة صورة الخريطة"
      description={snapshot.isolated ? 'تظهر جميع الفئات في الصورة.' : 'صورة للخريطة والقراءات المحددة.'}
      filename={`atlas-nights-${selection.gov ?? 'syria'}-${base ? base.ym + '-' : ''}${month.ym}-${selection.view}.png`}
      defaultFormat="square"
      analyticsModule="atlas-nights"
      cardStatus={status}
      cardRevision={key}
      onRetryCard={dataError ? onRetryData : () => setAttempt((value) => value + 1)}
      shareTitle={title}
      shareText={url}
      extraActions={<Button type="button" variant="outline" onClick={() => void copyText(url)}>نسخ الرابط</Button>}
      renderCard={({ themeId, cardRef }) => (
        <BrandShareFrame ref={cardRef} themeId={themeId} moduleLabel={`${title} · ${place ? `محافظة ${place}` : 'كل سوريا'}`}
          shareUrl="syrian.zone/atlas/nights" format="square" fixedSquare width={560}>
          <div className="flex h-full flex-col gap-1.5 text-sm leading-tight">
            {grouped && recurrence ? (
              <div>
                <p className="font-semibold">تكرار الضوء · {SYRIAN_MONTHS_AR[recurrence.month - 1]} {nightsYearSpan(recurrence.group)}</p>
                {recurrence.counts && <p>{formatNumber(recurrence.counts.all, 0)} خلية بلغت العتبة في كل السنوات</p>}
              </div>
            ) : (
              <div className="flex justify-between gap-3">
                {base && <div>
                  <p className="font-semibold">{swipe ? `المرجعي · ${selection.split}%` : 'المرجعي'} · {monthName(base)}</p>
                  {!change && <p>متوسط الإشعاع {mean(baseReading)}</p>}
                </div>}
                <div>
                  <p className="font-semibold">{base && (swipe ? `المختار · ${100 - selection.split}% · ` : 'المختار · ')}{monthName(month)}</p>
                  {!change && <p>متوسط الإشعاع {mean(selectedReading)}</p>}
                </div>
              </div>
            )}
            <div ref={setStyleNode} className="sz-nights-stage flex min-h-0 flex-1 items-center justify-center overflow-hidden rounded-md bg-nights-surface">
              {src && <img src={src} alt={`خريطة الإضاءة الليلية · ${place ?? 'كل سوريا'}`}
                style={{ height: '100%', width: 'auto', maxWidth: '100%', objectFit: 'contain' }} />}
            </div>
            <div className="sz-nights-stage rounded-md bg-nights-surface px-2 py-1 text-nights-ink">
              {grouped && recurrence ? (
                <>
                  <p className="text-xs">عتبة الإضاءة <bdi dir="ltr">≥ {LIT_THRESHOLD} {units}</bdi> · عدد السنوات التي بلغت فيها الخلية العتبة</p>
                  {recurrence.counts && <ul className="grid grid-cols-2 gap-x-2 gap-y-0.5 text-xs">
                    {recurrenceLegend(recurrence.group.length).filter(({ category }) => !recurrence.exact || category !== 'uncertain').map(({ category, label, numeric }) => <li key={category} className="flex items-center gap-1.5">
                      <NightsClassSwatch category={category} />
                      <bdi dir={numeric ? "ltr" : undefined}>{label}</bdi> <bdi dir="ltr" className="font-semibold">{formatNumber(recurrence.counts?.[category], 0)}</bdi>
                    </li>)}
                  </ul>}
                </>
              ) : change ? (
                <>
                  <p className="text-xs">عتبة الإضاءة <bdi dir="ltr">≥ {LIT_THRESHOLD} {units}</bdi></p>
                  {comparison && <ul className="grid grid-cols-2 gap-x-2 gap-y-0.5 text-xs">
                    {NIGHT_LEGEND_ORDER.filter((category) => !comparison.exact || category !== 'uncertain').map((category) => <li key={category} className="flex items-center gap-1.5">
                      <NightsClassSwatch category={category} />
                      {NIGHT_CLASS_LABELS[category]} <bdi dir="ltr" className="font-semibold">{formatNumber(comparison.counts[category], 0)}</bdi>
                    </li>)}
                  </ul>}
                </>
              ) : <div className="flex gap-4"><NightsRadianceLegend manifest={manifest} /></div>}
            </div>
            {place && <p className="text-xs">{selectedReading?.method === 'prequantized_grid' ? 'متوسطات الخلايا قبل الترميز' : 'تقدير من الشبكة'}{selection.gov === 'damascus' && offsets && ` · تمثّل دمشق ${formatNumber(offsets.length, 0)} خلايا فقط`}</p>}
            {(change || grouped) && <p className="text-xs">
              {(change ? comparison?.exact : recurrence?.exact)
                ? 'حُدّد بلوغ العتبة من متوسط كل خلية قبل ترميزها.' : 'أعداد تقريبية من الشبكة المخزّنة.'}
            </p>}
            <p className="text-xs" dir="ltr">{manifest.source.satellite ?? 'Suomi NPP'} · {manifest.source.name_ar} · DOI {manifest.source.doi}</p>
          </div>
        </BrandShareFrame>
      )}
    />
  );
}
