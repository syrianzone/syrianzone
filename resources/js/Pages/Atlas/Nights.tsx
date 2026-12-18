import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from '@inertiajs/react';
import { Button } from '@/Components/ui/button';
import { notify } from '@/Lib/notify';
import { PageHeader, PageShell } from '@/Components/layout';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/Components/ui/table';
import MainLayout from '@/Layouts/MainLayout';
import { copyText } from '@/Lib/copy';
import { useTabList } from '@/Lib/useTabList';
import { GOVERNORATES_BY_ID, governorateOptions } from '@/Domain/geography/governorates';
import { SYRIAN_MONTHS_AR } from '@/Lib/syrian-date';
import { formatNumber } from '@/Lib/number';
import { type NightsDetailManifest } from './_lib/nightsDetail';
import { useNightsDetail } from './_lib/useNightsDetail';
import { NightsQuality } from './_components/NightsQuality';
import { loadQuality, loadRegionalEvidence, loadThresholds, nightsEvidence, registerNightsGrid } from './_lib/nightsEvidence';
import { useNightsEvidence } from './_lib/useNightsEvidence';
import { NightsCanvas } from './_components/NightsCanvas';
import { NightsChangeLegend, NightsDateSelect, NightsPairReadings, NightsSplitControls, formatCoverage, formatLitShare } from './_components/NightsComparison';
import { NightsTimeline, nightsControl } from './_components/NightsTimeline';
import { NightsRadianceLegend } from './_components/NightsRadianceLegend';
import { NightsShare, type NightsShareSnapshot } from './_components/NightsShare';
import { downloadNightsCsv, nightsCsv, nightsMonthlyRows } from './_lib/nightsCsv';
import { NightsCellReading, NightsHistory } from './_components/NightsHistory';
import { cellSeries, cellValue, nightsCellAt, nightsCellBox } from './_lib/nightsHistory';
import { NightsRecurrenceLegend, NightsRecurrenceSummary, nightsYearSpan } from './_components/NightsRecurrence';
import { recurrenceCells, recurrenceCounts, type RecurrenceClass } from './_lib/nightsRecurrence';
import { NightsYears } from './_components/NightsYears';
import { fitNightsMap, nightsLocatorLimit, NIGHTS_ANCHORS, NIGHTS_NATIONAL_CROP } from './_lib/nightsMap';
import { loadNightsPlaces, maskNightCodes, nationalReading, regionalSeries } from './_lib/nightsPlaces';
import { LIT_THRESHOLD, codesForMonth, decodeGrids, monthName, nearestNightsMonthOfYear, nightsMonthGroup, nightsTimeline, type NightsManifest, type NightsSeries, type NightsTimelineEntry } from './_lib/nights';

import {
  NIGHTS_COMPARISON_VIEWS, NIGHTS_DEFAULT_SPLIT, compareNights, defaultReference, formatNightsDelta,
  nightsShareUrl, restoreNightsSelection, shareNightsParams, thresholdBins, updateNightsUrl,
  type NightIsolation, type NightsComparisonView, type NightsSelection,
} from './_lib/nightsComparison';

const PLAYBACK_MS = 360;
const SINGLE_VIEW = { view: 'single', split: NIGHTS_DEFAULT_SPLIT, playing: false } as const;
type PageSelection = NightsSelection & { playing: boolean };
const places = governorateOptions();
const OVERVIEW_NOTE = 'تُحسب الإحصاءات والسلسلة الزمنية من الشبكة العامة.';
const DISCLOSURE_CLASS = 'min-h-11 cursor-pointer py-3 font-semibold text-foreground focus-visible:outline-2 focus-visible:outline-ring';

type GridState =
  | { status: 'loading' | 'fetch-error' | 'decode-error' | 'empty'; grids: null }
  | { status: 'painting' | 'ready' | 'render-error'; grids: Uint8Array };

interface NightsPageProps {
  nights: NightsManifest;
  detail?: NightsDetailManifest | null;
  seriesOptions?: { id: NightsSeries; satellite: string }[];
  unavailableSeries?: boolean;
}

export default function AtlasNightsPage(props: NightsPageProps) {
  return <NightsRecord key={props.nights.series ?? 'vnp46a3'} {...props} />;
}

function NightsRecord({ nights, detail, seriesOptions = [], unavailableSeries }: NightsPageProps) {
  const series = nights.series === 'vj146a3' ? 'vj146a3' : 'vnp46a3';
  const single = useMemo(() => ({ ...SINGLE_VIEW, series } as const), [series]);
  const entries = useMemo(() => nightsTimeline(nights.months), [nights.months]);
  const newest = entries.at(-1);
  const [selection, setSelection] = useState<PageSelection>({ ...single, month: newest?.month.ym });
  const [urlRead, setUrlRead] = useState(false);
  const [writeSelection, setWriteSelection] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [isolation, setIsolation] = useState<NightIsolation>();
  const [recurrenceIsolation, setRecurrenceIsolation] = useState<RecurrenceClass>();
  const returnMonth = useRef<string | undefined>(undefined);
  const [selectionNote, setSelectionNote] = useState(unavailableSeries ? 'السجل المطلوب غير متاح. يُعرض سجل Suomi NPP.' : '');
  const [qualityOpen, setQualityOpen] = useState(false);
  const [qualityMarked, setQualityMarked] = useState(false);
  const [detailNote, setDetailNote] = useState('');
  const pendingFocus = useRef<string | null>(null);
  const [grid, setGrid] = useState<GridState>(() => ({ status: newest ? 'loading' : 'empty', grids: null }));
  const [attempt, setAttempt] = useState(0);
  const [placeAttempt, setPlaceAttempt] = useState(0);
  const [placeIndex, setPlaceIndex] = useState<{ grid: NightsManifest['grid']; offsets: Awaited<ReturnType<typeof loadNightsPlaces>>; mask: number[] }>();
  const [placeFailure, setPlaceFailure] = useState<{ grid: NightsManifest['grid']; attempt: number }>();
  const crop = NIGHTS_NATIONAL_CROP;
  const [showNames, setShowNames] = useState(true);
  const [announcement, setAnnouncement] = useState('');
  const [share, setShare] = useState<NightsShareSnapshot>();
  const shareTrigger = useRef<HTMLButtonElement>(null);
  const mapPane = useRef<HTMLDivElement>(null);
  const dateRef = useRef<HTMLHeadingElement>(null);
  const [cell, setCell] = useState<{ digest: string; offset: number }>();
  const [cellAnnouncement, setCellAnnouncement] = useState('');
  const inspectionTrigger = useRef<HTMLButtonElement>(null);
  const placePickerRef = useRef<HTMLSelectElement>(null);

  const selectedIndex = entries.findIndex(({ month }) => month.ym === selection.month);
  const index = selectedIndex < 0 ? Math.max(0, entries.length - 1) : selectedIndex;
  const entry = entries[index];
  const current = entry?.month;
  const reference = entries.find(({ month }) => month.ym === selection.base);
  const recurring = selection.view === 'recurrence';
  const view = selection.view === 'change' ? 'change' : 'swipe';
  const change = Boolean(reference && view === 'change');
  const gov = selection.gov;
  const place = gov ? GOVERNORATES_BY_ID[gov].nameAr : undefined;
  const placeOffsets = placeIndex?.grid === nights.grid ? placeIndex.offsets : undefined;
  const offsets = gov ? placeOffsets?.get(gov) : undefined;
  const nationalMask = placeIndex?.grid === nights.grid ? placeIndex.mask : undefined;
  const mask = gov ? offsets : nationalMask;
  const placeError = !mask && placeFailure?.grid === nights.grid && placeFailure.attempt === placeAttempt;
  const digest = nights.grid.packed_sha256;
  const cellMask = useMemo(() => new Set(mask), [mask]);
  const anchors = useMemo(() => NIGHTS_ANCHORS.map(({ id, nameAr, x, y }) => ({
    id, nameAr, offset: nightsCellAt(nights.grid, x, y, cellMask),
  })), [nights.grid, cellMask]);
  const initialCell = anchors.find(({ offset }) => offset !== undefined)?.offset;
  const cellOffset = cell?.digest === digest && !gov && !reference && !recurring ? cell.offset : undefined;
  const inspecting = cellOffset !== undefined;
  const detailManifest = detail?.version === 1 && detail.product === 'VNP46A3.002' &&
    detail.encoding === 'zlib-uint8-mask-lsb' && detail.overview_sha256 === digest ? detail : undefined;
  const detailMonth = !inspecting && !reference && !recurring ? detailManifest?.months.find(({ ym }) => ym === current?.ym) : undefined;
  const fine = useNightsDetail(detailManifest?.grid, detailMonth);
  const detailPlane = !selection.playing && fine.state?.status === 'ready' ? fine.state.plane : undefined;

  function returnToOverview(reason: string) {
    if (fine.state) {
      fine.close();
      setDetailNote(reason);
    } else setDetailNote('');
  }
  const canPlay = grid.status === 'ready' && entries.length > 1 && !reference && !recurring && (!gov || Boolean(offsets));
  const sampleA = entries.find(({ month }) => month.ym === '2012-10');
  const sampleB = entries.find(({ month }) => month.ym === '2026-10');
  const bins = useMemo(() => thresholdBins(nights.lut.values), [nights.lut.values]);
  const grids = grid.grids;
  const calendarGroup = current?.month;
  const recurrenceOptions = useMemo(() => SYRIAN_MONTHS_AR.map((label, index) => {
    const month = index + 1;
    return {
      month, label,
      group: nightsMonthGroup(entries, month, nights.skipped_months),
      available: entries.some((entry) => entry.month.month === month),
    };
  }), [entries, nights.skipped_months]);
  const group = calendarGroup === undefined ? undefined : recurrenceOptions[calendarGroup - 1].group;
  const evidence = useMemo(() => nightsEvidence(nights), [nights]);
  const thresholdRequest = useMemo(() => evidence && grids
    ? () => loadThresholds(grids, evidence, nights) : undefined, [evidence, grids, nights]);
  const canUseRecurrence = recurring && group?.every(({ entry }) => entry && evidence?.dates.includes(entry.month.ym));
  const canUsePair = change && current && reference && evidence?.dates.includes(current.ym) && evidence.dates.includes(reference.month.ym);
  const thresholds = useNightsEvidence(canUsePair || canUseRecurrence ? thresholdRequest : undefined)?.data;
  const recurrencePlanes = useMemo(() => {
    if (!canUseRecurrence || !group || !thresholds) return;
    const planes = group.map(({ entry }) => entry && thresholds.get(entry.month.ym));
    return planes.every((plane) => plane !== undefined) ? planes : undefined;
  }, [canUseRecurrence, group, thresholds]);
  const recurringCells = useMemo(() => recurring && grids && nationalMask && group && calendarGroup !== undefined
    ? recurrenceCells(grids, nights, calendarGroup, group, nationalMask, bins, recurrencePlanes) : undefined,
  [recurring, grids, nights, calendarGroup, group, nationalMask, bins, recurrencePlanes]);
  const counts = useMemo(() => recurringCells && mask ? recurrenceCounts(recurringCells, mask) : undefined, [recurringCells, mask]);
  const recurrence = recurring && group && calendarGroup !== undefined
    ? { month: calendarGroup, group, counts, exact: Boolean(recurrencePlanes) } : undefined;
  const cellCodes = useMemo(() => grids && cellOffset !== undefined ? cellSeries(grids, nights, cellOffset) : undefined,
    [grids, nights, digest, cellOffset]);

  function cellLabel(offset: number) {
    const anchor = anchors.find((item) => item.offset === offset);
    if (anchor) return `خلية قرب ${anchor.nameAr}`;
    const box = nightsCellBox(nights.grid, offset);
    const { west, east, north, south, frame_width, frame_height } = nights.grid;
    const lon = west + (box.x + box.w / 2) / frame_width * (east - west);
    const lat = north - (box.y + box.h / 2) / frame_height * (north - south);
    return `خلية عند ${formatNumber(lat, 2)}° شمالًا، ${formatNumber(lon, 2)}° شرقًا`;
  }

  function chooseCell(offset: number, settled = true) {
    setCell((previous) => previous?.offset === offset && previous.digest === digest ? previous : { digest, offset });
    if (settled && entry && grids) {
      const code = grids[entry.gridIndex * nights.grid.bytes_per_month + offset];
      announceCell(offset, entry, code);
    }
  }

  function announceCell(offset: number, date: NightsTimelineEntry, code: number) {
    const units = code === nights.lut.nodata ? '' : ` ${nights.source.units_ar}`;
    setCellAnnouncement(`${cellLabel(offset)}، ${monthName(date.month)}، ${cellValue(code, nights)}${units}`);
  }

  const aIndex = reference?.gridIndex;
  const bIndex = entry?.gridIndex;
  const national = useMemo(() => nights.months.map(nationalReading), [nights.months]);
  const regionalRequest = useMemo(() => evidence && grids && placeOffsets
    ? () => loadRegionalEvidence(grids, evidence, nights, placeOffsets) : undefined, [evidence, grids, nights, placeOffsets]);
  const preciseRegional = useNightsEvidence(gov ? regionalRequest : undefined)?.data;
  const readings = useMemo(() => {
    if (!gov) return national;
    if (!grids || !offsets) return;
    const fallback = regionalSeries(grids, nights, gov, offsets);
    return preciseRegional
      ? nights.months.map(({ ym }, i) => preciseRegional.get(ym)?.get(gov) ?? fallback[i])
      : fallback;
  }, [gov, grids, nights, offsets, national, preciseRegional]);
  const monthlyRows = useMemo(() => nightsMonthlyRows(entries, readings), [entries, readings]);
  const regionalMeans = useMemo(() => gov ? entries.map(({ gridIndex }) => readings?.[gridIndex]?.mean ?? null) : undefined,
    [gov, entries, readings]);
  const activeReading = bIndex === undefined ? undefined : readings?.[bIndex];
  const baseReading = aIndex === undefined ? undefined : readings?.[aIndex];
  const rawA = useMemo(() => grids && aIndex !== undefined ? codesForMonth(grids, nights, aIndex) : undefined, [grids, nights, aIndex]);
  const rawB = useMemo(() => grids && bIndex !== undefined ? codesForMonth(grids, nights, bIndex) : undefined, [grids, nights, bIndex]);
  const aCodes = useMemo(() => gov ? rawA && offsets && maskNightCodes(rawA, offsets) : rawA, [gov, rawA, offsets]);
  const bCodes = useMemo(() => gov ? rawB && offsets && maskNightCodes(rawB, offsets) : rawB, [gov, rawB, offsets]);
  const qualityDate = current?.ym;
  const qualityAvailable = qualityDate && evidence?.quality?.[qualityDate];
  const qualityRequest = useMemo(() => grids && evidence && qualityAvailable && qualityDate && rawB && nationalMask && placeOffsets
    ? () => loadQuality(grids, evidence, qualityDate, rawB, nationalMask, placeOffsets)
    : undefined, [grids, evidence, qualityAvailable, qualityDate, rawB, nationalMask, placeOffsets]);
  const showQuality = Boolean(current && !reference && !recurring);
  const quality = useNightsEvidence(showQuality && qualityOpen && !selection.playing ? qualityRequest : undefined);
  const affected = quality?.data?.noGood;
  const affectedCount = affected && (offsets ? offsets.filter((offset) => affected.has(offset)).length : affected.size);
  const showQualityMarks = Boolean(qualityMarked && affectedCount && !detailPlane);
  const aMonth = reference?.month;
  const comparison = useMemo(() => {
    if (!aMonth || !current || !rawA || !rawB || (gov && !offsets)) return undefined;
    try {
      return compareNights(
        { codes: rawA, month: aMonth, threshold: thresholds?.get(aMonth.ym) },
        { codes: rawB, month: current, threshold: thresholds?.get(current.ym) },
        bins, offsets,
      );
    } catch {
      return undefined;
    }
  }, [aMonth, current, rawA, rawB, bins, gov, offsets, thresholds]);

  const changeView = useCallback((view: NightsComparisonView) => {
    setIsolation(undefined);
    setDragging(false);
    setSelection((active) => ({ ...active, view }));
  }, []);
  const tabs = useTabList({ ids: NIGHTS_COMPARISON_VIEWS, active: view, onChange: changeView });
  const swipeTab = tabs.tabProps('swipe');
  const { min, max } = nights.display;
  const { units } = nights.source;
  const summary = entry ? describeReading(entry) : '';

  function describeReading(date: NightsTimelineEntry) {
    const reading = readings?.[date.gridIndex];
    const label = `${place ?? 'كل سوريا'}، ${monthName(date.month)}`;
    if (reading?.mean == null) return `${label}، لا تتوفر قراءة.`;
    return `${label}، متوسط الإشعاع ${formatNumber(reading.mean, gov ? 4 : 2)} ${nights.source.units_ar}، ونسبة الخلايا المضيئة ${formatLitShare(reading.lit, gov ? 2 : 1)}.`;
  }
  const error = {
    'fetch-error': 'تعذّر تحميل شبكة الإضاءة.',
    'decode-error': 'تعذّرت قراءة بيانات شبكة الإضاءة.',
    'render-error': 'تعذّر رسم خريطة الإضاءة.',
  };

  useEffect(() => {
    if (urlRead) return;
    const restored = restoreNightsSelection(new URLSearchParams(window.location.search), entries, nights.skipped_months, series);
    if (restored.hasSelection) {
      setSelection({ ...restored.selection, playing: false });
      setWriteSelection(true);
    }
    if (restored.unavailable) {
      setSelectionNote((note) => [note, 'الشهر المطلوب غير متاح في هذا السجل. يُعرض أحدث شهر متاح.'].filter(Boolean).join(' '));
    }
    setUrlRead(true);
  }, [entries, nights.skipped_months, series, urlRead]);

  useEffect(() => {
    if (!urlRead || !writeSelection || selection.playing || dragging) return;
    const settle = window.setTimeout(() => {
      const currentUrl = window.location.href;
      const next = updateNightsUrl(currentUrl, selection);
      if (next !== currentUrl) window.history.replaceState(window.history.state, '', next);
    }, 160);
    return () => window.clearTimeout(settle);
  }, [urlRead, writeSelection, selection, dragging]);

  useEffect(() => {
    if (!pendingFocus.current) return;
    document.getElementById(pendingFocus.current)?.focus();
    pendingFocus.current = null;
  }, [selection.view]);

  useEffect(() => {
    if (nights.months.length === 0) {
      setGrid({ status: 'empty', grids: null });
      return;
    }
    const controller = new AbortController();
    setGrid({ status: 'loading', grids: null });

    async function load() {
      let packed: ArrayBuffer;
      try {
        const response = await fetch(nights.grid.packed_asset, { signal: controller.signal, cache: attempt ? 'reload' : 'default' });
        if (!response.ok) throw new Error('Night lights grid request failed.');
        packed = await response.arrayBuffer();
      } catch {
        if (!controller.signal.aborted) setGrid({ status: 'fetch-error', grids: null });
        return;
      }
      if (controller.signal.aborted) return;
      try {
        const decoded = decodeGrids(nights, new Uint8Array(packed));
        if (evidence) registerNightsGrid(decoded, packed);
        setGrid({ status: 'painting', grids: decoded });
      } catch {
        setGrid({ status: 'decode-error', grids: null });
      }
    }

    void load();
    return () => controller.abort();
  }, [nights, attempt, evidence]);

  useEffect(() => {
    setRecurrenceIsolation(undefined);
  }, [grids, group, mask]);

  const needsPlaceIndex = Boolean(newest) && placeIndex?.grid !== nights.grid && !placeError;
  useEffect(() => {
    if (!needsPlaceIndex) return;
    let active = true;
    void loadNightsPlaces(nights.grid, placeAttempt > 0).then((offsets) => {
      if (active) setPlaceIndex({ grid: nights.grid, offsets, mask: Array.from(offsets.values()).flat().sort((a, b) => a - b) });
    }).catch(() => {
      if (active) setPlaceFailure({ grid: nights.grid, attempt: placeAttempt });
    });
    return () => { active = false; };
  }, [needsPlaceIndex, nights.grid, placeAttempt]);

  const selectPlace = useCallback((gov?: string) => {
    setCell(undefined);
    setCellAnnouncement('');
    setSelection((active) => ({ ...active, gov, playing: false }));
    setWriteSelection(true);
    setIsolation(undefined);
    setRecurrenceIsolation(undefined);
    setSelectionNote('');
    setAnnouncement('');
  }, []);

  useEffect(() => {
    if ((!gov && !inspecting) || share) return;
    function clearPlace(event: KeyboardEvent) {
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      const openSelect = CSS.supports('selector(:open)') ? 'select:open' : 'select';
      if (document.activeElement?.closest(`${openSelect}, [role="combobox"][aria-expanded="true"], [role="dialog"]`) ||
          document.querySelector('[role="listbox"][data-state="open"], dialog[open], [role="dialog"][data-state="open"]')) return;
      if (inspecting) exitInspection();
      else selectPlace();
    }
    document.addEventListener('keydown', clearPlace);
    return () => document.removeEventListener('keydown', clearPlace);
  }, [gov, inspecting, selectPlace, share]);

  const onRasterStatus = useCallback((status: 'ready' | 'render-error') => {
    setGrid((state) => state.grids && state.status !== status ? { status, grids: state.grids } : state);
  }, []);

  const pause = useCallback(() => {
    if (!selection.playing) return;
    setSelection({ ...selection, playing: false });
    if (summary) setAnnouncement(summary);
  }, [selection, summary]);

  useEffect(() => {
    if (!selection.playing) return;
    if (!canPlay || document.hidden || !entries[index + 1]) {
      pause();
      return;
    }
    const onVisibilityChange = () => {
      if (document.hidden) pause();
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    const timer = window.setTimeout(() => {
      setSelection((active) => active === selection
        ? { ...active, month: entries[index + 1].month.ym }
        : active);
    }, PLAYBACK_MS);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [canPlay, entries, index, pause, selection]);

  function exitInspection() {
    setCell(undefined);
    setCellAnnouncement('');
    inspectionTrigger.current?.focus();
  }

  function select(entry: NightsTimelineEntry, announce = false) {
    const month = entry.month.ym;
    setWriteSelection(true);
    setIsolation(undefined);
    if (month !== current?.ym) returnToOverview('عُدت إلى الشبكة العامة عند تغيير الشهر.');
    if (recurring) {
      finishRecurrence(entry);
      return;
    }
    if (month === selection.base) {
      if (document.activeElement?.id === 'nights-selected') pendingFocus.current = 'nights-start-comparison';
      setSelection({ ...single, month, gov });
      setSelectionNote('أُنهِيت المقارنة لأن الشهر المختار يطابق الشهر المرجعي.');
    } else {
      setSelection({ ...selection, month, playing: false });
      setSelectionNote('');
    }
    if (cellCodes && cellOffset !== undefined) {
      if (announce) announceCell(cellOffset, entry, cellCodes[entry.gridIndex]);
      else setCellAnnouncement('');
      setAnnouncement('');
    } else if (announce || selection.playing) {
      setAnnouncement(describeReading(entry));
    } else setAnnouncement('');
  }

  function startRecurrence() {
    if (!current || !group || group.length < 2) return;
    returnToOverview('يستخدم عرض تكرار الضوء الشبكة العامة.');
    returnMonth.current = current.ym;
    setCell(undefined);
    setCellAnnouncement('');
    setAnnouncement('');
    setSelectionNote('');
    setWriteSelection(true);
    pendingFocus.current = 'nights-date';
    setSelection({ ...single, month: current.ym, gov, view: 'recurrence' });
  }

  function finishRecurrence(date?: NightsTimelineEntry) {
    pendingFocus.current = date ? 'nights-date' : 'nights-start-recurrence';
    setSelection({ ...single, month: date?.month.ym ?? returnMonth.current ?? current?.ym, gov });
    setRecurrenceIsolation(undefined);
    returnMonth.current = undefined;
  }

  function changeRecurrenceMonth(month: number) {
    if (!current) return;
    const next = nearestNightsMonthOfYear(entries, month, current.year);
    if (!next) return;
    setRecurrenceIsolation(undefined);
    setSelection((active) => ({ ...active, month: next.month.ym }));
  }

  function togglePlayback() {
    if (selection.playing) pause();
    else if (canPlay) {
      returnToOverview('يستخدم تشغيل الأشهر الشبكة العامة.');
      setAnnouncement('');
      setCellAnnouncement('');
      setWriteSelection(true);
      setSelectionNote('');
      setSelection({ ...single, gov, month: (entry === newest ? entries[0] : entry).month.ym, playing: true });
    }
  }

  function compare(a: NightsTimelineEntry, b: NightsTimelineEntry) {
    returnToOverview('تستخدم المقارنة الشبكة العامة للشهرين.');
    setCell(undefined);
    setCellAnnouncement('');
    setWriteSelection(true);
    setAnnouncement('');
    setSelectionNote('');
    setIsolation(undefined);
    if (!reference) pendingFocus.current = swipeTab.id;
    setSelection({ series, month: b.month.ym, base: a.month.ym, view: 'swipe', split: NIGHTS_DEFAULT_SPLIT, playing: false, gov });
  }

  function exitComparison() {
    pendingFocus.current = 'nights-start-comparison';
    setIsolation(undefined);
    setDragging(false);
    setSelection({ ...single, month: current?.ym, gov });
  }

  const setSplit = useCallback((split: number) => {
    setSelection((active) => active.split === split ? active : { ...active, split });
  }, []);

  const invalidPair = Boolean(aCodes && bCodes && !comparison);
  const mapError = grid.status === 'fetch-error' || grid.status === 'decode-error' || grid.status === 'render-error'
    ? error[grid.status] : placeError ? 'تعذّر تحميل نطاق الخريطة.' : invalidPair ? 'تعذّرت مطابقة خلايا الشهرين.' : null;

  function openShare() {
    if (!current) return;
    returnToOverview('تستخدم صورة المشاركة الشبكة العامة.');
    pause();
    const pane = mapPane.current;
    setShare({
      selection, month: current, base: aMonth, place, crop, isolated: Boolean((change && isolation) || (recurring && recurrenceIsolation)),
      nameLimit: showNames && pane ? nightsLocatorLimit(fitNightsMap(crop, pane.clientWidth, pane.clientHeight).viewport.w) : 0,
      origin: window.location.origin,
    });
  }

  function downloadMonths() {
    const file = nightsCsv(monthlyRows, nights, gov);
    if (!file) return;
    returnToOverview('يستخدم ملف البيانات قراءات الشبكة العامة.');
    try {
      downloadNightsCsv(file);
    } catch {
      notify.error('تعذّر تنزيل بيانات الأشهر.');
    }
  }

  return (
    <MainLayout>
      <PageHeader title={nights.title_ar} description={nights.standfirst_ar}
        breadcrumbs={[{ label: 'أطلس سوريا', href: '/atlas' }, { label: nights.title_ar }]} />
      <PageShell className="pb-12">
        <article id="nights-stage" tabIndex={-1} className={`sz-nights-stage grid scroll-mt-20 gap-x-6 gap-y-3 rounded-2xl bg-nights-bg p-3 text-nights-ink sm:p-5 lg:grid-cols-[18rem_minmax(0,1fr)] ${recurring ? 'lg:grid-rows-[auto_auto_1fr]' : 'lg:grid-rows-[auto_1fr_auto]'}`} dir="rtl">
          <div className="flex flex-wrap items-baseline gap-x-4 gap-y-0 lg:col-start-1 lg:row-start-1 lg:self-start lg:pt-3">
            <label className="flex flex-wrap items-center gap-2 text-sm text-nights-muted">
              نطاق الخريطة
              <select ref={placePickerRef} value={gov ?? ''} onChange={(event) => selectPlace(event.target.value || undefined)} className={nightsControl}>
                <option value="">كل سوريا</option>
                {places.map(({ value, label }) => <option key={value} value={value}>محافظة {label}</option>)}
              </select>
            </label>
            {seriesOptions.length > 1 && (
              <nav aria-label="سجلات الأقمار الصناعية" className="flex flex-wrap gap-2">
                {seriesOptions.map(({ id, satellite }) => id === series ? (
                  <span key={id} aria-current="true" className={nightsControl}><bdi dir="ltr">{satellite}</bdi></span>
                ) : (
                  <Link key={id} href={`/atlas/nights?${shareNightsParams({ ...single, series: id, month: current?.ym, gov })}`} className={nightsControl}>
                    <bdi dir="ltr">{satellite}</bdi>
                  </Link>
                ))}
              </nav>
            )}
            <h2 id="nights-date" ref={dateRef} tabIndex={-1} className="sz-nights-date text-2xl font-bold leading-tight text-nights-accent lg:w-full lg:text-4xl">
              {recurring ? 'أين تكرّر الضوء؟' : current ? monthName(current) : 'لا توجد أشهر متاحة'}
            </h2>
            <p className="w-full text-xs text-nights-muted"><bdi dir="ltr">{nights.source.satellite ?? 'Suomi NPP'} · {nights.source.instrument ?? 'VIIRS'}</bdi></p>
            {!reference && !recurring && (
              <button id="nights-start-comparison" type="button" className={nightsControl} disabled={entries.length < 2}
                onClick={() => {
                  const base = entry && defaultReference(entries, entry);
                  if (base) compare(base, entry);
                }}>قارن بشهر آخر</button>
            )}
            {recurrence && <NightsRecurrenceSummary reading={recurrence} source={nights.source} />}
          </div>

          <section aria-label="خريطة الإضاءة الليلية في سوريا" className={`min-w-0 lg:col-start-2 lg:row-start-1 ${inspecting ? 'lg:row-span-3' : 'lg:row-span-2'}`}>
            {current && (
              <>
                {!recurring && <p className="sr-only">{summary}</p>}
                {reference && (
                  <div {...tabs.tabListProps} aria-label="طريقة عرض المقارنة" className="mb-2 flex flex-wrap gap-2">
                    <button type="button" {...swipeTab} className={nightsControl + ' aria-selected:border-nights-accent'}>مقارنة الشهرين</button>
                    <button type="button" {...tabs.tabProps('change')} className={nightsControl + ' aria-selected:border-nights-accent'}>أين تغيّرت الإضاءة؟</button>
                  </div>
                )}
                <div {...(reference ? tabs.panelProps(view) : {})} className="rounded-lg focus-visible:outline-2 focus-visible:outline-nights-accent">
                  {reference && (
                    <div className="mb-1 flex flex-wrap justify-between gap-x-4 text-sm text-nights-ink">
                      <span>المرجعي · {monthName(reference.month)}</span>
                      <span>المختار · {monthName(current)}</span>
                    </div>
                  )}
                  <NightsCanvas manifest={nights} paneRef={mapPane} detail={detailPlane} onDetailError={fine.renderError}
                      codes={mapError ? undefined : recurring ? recurringCells : change ? comparison?.cells : bCodes}
                      reveal={reference && view === 'swipe' ? { codes: mapError ? undefined : aCodes, split: selection.split, onSplit: setSplit, onDragging: setDragging } : undefined}
                      mode={recurring ? 'recurrence' : change ? 'change' : 'radiance'} isolation={recurring ? recurrenceIsolation : isolation} showNames={showNames} gov={gov} offsets={mask} crop={crop}
                      probe={cellOffset !== undefined ? { offset: cellOffset, mask: cellMask, onChoose: chooseCell } : undefined}
                      qualityOffsets={showQualityMarks ? quality?.data?.noGood : undefined}
                      onPlace={selectPlace} onStatus={onRasterStatus} overlay={<>
                        {!mapError && (grid.status === 'loading' || grid.status === 'painting') && (
                          <p role="status" className="absolute inset-x-0 bottom-2 mx-auto w-fit rounded-lg bg-nights-surface px-3 py-2 text-sm text-nights-ink">
                            جارٍ تحميل بيانات الأشهر…
                          </p>
                        )}
                        {mapError && (
                          <div className="absolute inset-x-2 bottom-2 mx-auto flex w-fit flex-wrap items-center justify-center gap-2 rounded-lg bg-nights-surface p-2 text-sm">
                            <p role="status">{mapError}</p>
                            <button type="button" className={nightsControl} onClick={() => {
                              if (placeError) setPlaceAttempt((value) => value + 1);
                              else if (grid.status === 'render-error') setGrid({ status: 'painting', grids: grid.grids });
                              else setAttempt((value) => value + 1);
                            }}>إعادة المحاولة</button>
                          </div>
                        )}
                      </>} />
                  {reference && view === 'swipe' && <NightsSplitControls split={selection.split} onSplit={setSplit} onDragging={setDragging} />}
                  {change && <NightsChangeLegend result={comparison} units={units} isolation={isolation} onIsolate={setIsolation} place={place} />}
                  <p role={fine.state?.status === 'error' ? undefined : 'status'} className={fine.state || detailNote ? 'mt-1 text-sm text-nights-ink' : 'sr-only'}>
                    {fine.state?.status === 'loading' ? 'الشبكة العامة معروضة. جارٍ تنزيل التفاصيل…'
                      : fine.state?.status === 'error' ? 'تعذّر تحميل تفاصيل شبكة المصدر. الشبكة العامة معروضة.'
                      : detailPlane ? 'تفاصيل شبكة المصدر · 15 ثانية قوسية' : detailNote}
                  </p>
                  <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-0.5">
                    {!change && !recurring && <NightsRadianceLegend manifest={nights} />}
                    <button type="button" className={nightsControl} onClick={() => setShowNames((value) => !value)}>
                      {showNames ? 'إخفاء الأسماء' : 'إظهار الأسماء'}
                    </button>
                    {detailMonth && (
                      <button type="button" className={nightsControl} disabled={grid.status !== 'ready' || Boolean(mapError)}
                        onClick={() => {
                          if (fine.state?.status === 'ready' || fine.state?.status === 'loading') {
                            returnToOverview('الشبكة العامة معروضة.');
                          } else {
                            pause();
                            setDetailNote('');
                            setQualityMarked(false);
                            fine.open();
                          }
                        }}>
                        {fine.state?.status === 'ready' ? 'عرض الشبكة العامة'
                          : fine.state?.status === 'loading' ? 'إلغاء تنزيل التفاصيل'
                          : fine.state?.status === 'error' ? 'أعد تنزيل التفاصيل'
                          : <>تفاصيل أدق <bdi dir="ltr">({formatNumber(detailMonth.bytes / 1024, 0)} KiB)</bdi></>}
                      </button>
                    )}
                    {!gov && !reference && !recurring && (
                      <button ref={inspectionTrigger} type="button" className={nightsControl}
                        disabled={initialCell === undefined || grid.status !== 'ready'}
                        onClick={() => {
                          if (inspecting) exitInspection();
                          else if (initialCell !== undefined) {
                            returnToOverview('يستخدم استكشاف الخلايا الشبكة العامة.');
                            setSelection((active) => ({ ...active, playing: false }));
                            setAnnouncement('');
                            chooseCell(initialCell);
                          }
                        }}>{inspecting ? 'إنهاء الاستكشاف' : 'استكشف خلية'}</button>
                    )}
                  </div>
                  {showQuality && current && (
                    <NightsQuality date={monthName(current)} data={quality?.data} gov={gov} open={qualityOpen}
                      loading={Boolean(qualityAvailable && !quality?.failed && !selection.playing &&
                        (qualityRequest || grid.status === 'loading' || (grids && !placeError && !placeOffsets)))}
                      affectedCount={affectedCount} playing={selection.playing}
                      canMark={grid.status === 'ready' && !mapError} marked={showQualityMarks}
                      onOpen={(open) => {
                        setQualityOpen(open);
                        if (!open) setQualityMarked(false);
                      }}
                      onMark={() => {
                        returnToOverview('الشبكة العامة معروضة.');
                        setQualityMarked((marked) => !marked);
                      }} />
                  )}
                  {reference && !change && grid.status !== 'ready' && (
                    <p className="mt-2 text-sm text-nights-muted">تتطلب مقارنة الخلايا شبكة الإضاءة.</p>
                  )}
                </div>
                {reference && <div {...tabs.panelProps(view === 'swipe' ? 'change' : 'swipe')} hidden />}
              </>
            )}
          </section>

          {recurrence && (
            <div className="min-w-0 lg:col-start-1 lg:row-start-2 lg:row-span-2">
              <NightsRecurrenceLegend reading={recurrence} isolation={recurrenceIsolation} onIsolate={setRecurrenceIsolation} />
            </div>
          )}

          <p role="status" className="sr-only">{cellAnnouncement}</p>
          {cellOffset !== undefined && entry && cellCodes && (
            <div className="min-w-0 lg:col-start-1 lg:row-start-2">
              <NightsCellReading label={cellLabel(cellOffset)} code={cellCodes[entry.gridIndex]} manifest={nights} current={entry}
                offset={cellOffset} mask={cellMask} anchors={anchors} onChoose={chooseCell} />
            </div>
          )}

          <div className={recurring ? 'lg:col-start-2 lg:row-start-3 lg:self-start' : `lg:col-span-2 ${inspecting ? 'lg:row-start-4' : 'lg:row-start-3'}`}>
            <p role="status" className="sr-only">{announcement}</p>
            <p role="status" className={selectionNote ? 'mb-2 text-sm text-nights-ink' : 'sr-only'}>{selectionNote}</p>
            {recurrence ? (
              <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                <label className="flex flex-wrap items-center gap-2 text-sm text-nights-muted">
                  الشهر عبر السنوات
                  <select value={recurrence.month} className={nightsControl} onChange={(event) => changeRecurrenceMonth(Number(event.target.value))}>
                    {recurrenceOptions.map(({ month, label, available, group }) => (
                      <option key={month} value={month} disabled={!available || group.length < 2}>{label}</option>
                    ))}
                  </select>
                </label>
                <p className="text-sm text-nights-muted">{nightsYearSpan(recurrence.group)}</p>
                <button type="button" className={nightsControl} onClick={() => finishRecurrence()}>العودة إلى عرض شهر واحد</button>
              </div>
            ) : <NightsTimeline entries={entries} index={index} reference={reference} means={regionalMeans} units={units} playing={selection.playing}
              canPlay={canPlay} onPlay={togglePlayback} onScrub={pause} onSelect={select} />}
            {reference && current && (
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <NightsDateSelect id="nights-base" label="الشهر المرجعي" entries={entries} value={reference.month.ym} disabledMonth={current.ym}
                  onSelect={(base) => {
                    setIsolation(undefined);
                    setSelectionNote('');
                    setSelection({ ...selection, base: base.month.ym });
                  }} />
                <NightsDateSelect id="nights-selected" label="الشهر المختار" entries={entries} value={current.ym} onSelect={select} />
                <button type="button" className={nightsControl} onClick={() => {
                  setIsolation(undefined);
                  setSelection({ ...selection, month: reference.month.ym, base: current.ym });
                }}>تبديل الشهرين</button>
                <button type="button" className={nightsControl} onClick={exitComparison}>إنهاء المقارنة</button>
              </div>
            )}
            {current && !reference && !recurring && (
              <div className="mt-3 flex flex-wrap items-center gap-2">
                {sampleA && sampleB && (
                  <div className="flex flex-wrap items-center gap-2">
                    <button type="button" className={nightsControl} onClick={() => compare(sampleA, sampleB)}>
                      قارن {monthName(sampleA.month)} بـ{monthName(sampleB.month)}
                    </button>
                    {!gov && <p className="text-sm text-nights-muted">
                      المتوسط لأقرب جزء من مئة <bdi dir="ltr">{formatNumber(sampleA.month.mean_radiance, 2)} / {formatNumber(sampleB.month.mean_radiance, 2)} {units}</bdi>،
                      والفرق <bdi dir="ltr">{formatNightsDelta(sampleB.month.mean_radiance - sampleA.month.mean_radiance)} {units}</bdi>
                    </p>}
                  </div>
                )}
              </div>
            )}
            {current && (
              <div className="mt-2 flex flex-wrap gap-2">
                <button type="button" className={nightsControl} onClick={() => void copyText(nightsShareUrl(window.location.origin, selection))}>{inspecting ? 'نسخ رابط الخريطة' : 'نسخ الرابط'}</button>
                <button ref={shareTrigger} type="button" className={nightsControl} onClick={openShare}>مشاركة صورة الخريطة</button>
              </div>
            )}
          </div>

          {current && !recurring && (
            <div className={`space-y-3 lg:col-start-1 ${inspecting ? 'lg:row-start-3' : 'lg:row-start-2'}`}>
              {place && (
                <div className="space-y-1 text-sm text-nights-muted">
                  <p className="font-semibold text-nights-ink">محافظة {place}</p>
                  <p>{activeReading?.method === 'prequantized_grid' ? 'محسوب من متوسطات الخلايا قبل ترميزها' : 'تقدير من الشبكة المخزّنة'}</p>
                  {offsets && (gov === 'damascus'
                    ? <p>تمثّل دمشق {formatNumber(offsets.length, 0)} خلايا فقط في هذه الشبكة. لا يمكن تمييز الأحياء.</p>
                    : <p>{formatNumber(offsets.length, 0)} خلية في هذه الشبكة</p>)}
                  {!mapError && (!offsets || !grids) && <p role="status">جارٍ تحميل بيانات محافظة {place}…</p>}
                  <div className="flex flex-wrap items-center gap-2">
                    <button type="button" className={nightsControl} onClick={() => {
                      selectPlace();
                      placePickerRef.current?.focus();
                    }}>كل سوريا</button>
                    <a className="inline-flex min-h-11 items-center text-nights-accent underline underline-offset-4"
                      href={`/atlas?f=${gov}&u=gov%3A${gov}`}>المحافظة في أطلس سوريا</a>
                  </div>
                </div>
              )}
              {gov && ((activeReading?.valid === 0 || baseReading?.valid === 0) || (!grids && mapError)) &&
                <p className="text-sm text-nights-muted">لا تتوفر قراءات لبعض الأشهر في هذه المحافظة.</p>}
              {detailManifest && <p className="text-sm text-nights-muted">{OVERVIEW_NOTE}</p>}
              {reference ? (readings && (
                <NightsPairReadings a={baseReading} b={activeReading} units={units} regional={Boolean(gov)}
                  differentFootprints={comparison?.differentFootprints ?? (!gov && (reference.month.valid_share < 1 || current.valid_share < 1))} />
              )) : activeReading && <dl className="space-y-2 text-sm">
                <div>
                  <dt className="text-nights-muted">متوسط الإشعاع · {place ? `محافظة ${place}` : 'كل سوريا'}</dt>
                  <dd className="flex flex-wrap items-baseline gap-x-2">
                    <bdi dir="ltr" className="text-4xl font-semibold leading-none tabular-nums">{formatNumber(activeReading.mean, gov ? 4 : 2)}</bdi>
                    {activeReading.mean !== null && <bdi dir="ltr" className="text-nights-muted">{units}</bdi>}
                  </dd>
                </div>
                <div className="flex flex-wrap gap-x-2">
                  <dt>نسبة الخلايا المضيئة</dt>
                  <dd><bdi dir="ltr" className="font-semibold tabular-nums">{formatLitShare(activeReading.lit, gov ? 2 : 1)}</bdi>{' '}
                    <bdi dir="ltr" className="text-xs text-nights-muted">(≥ {LIT_THRESHOLD} {units})</bdi></dd>
                </div>
                <div className="flex flex-wrap gap-x-2 text-nights-muted">
                  <dt>أعلى قيمة</dt>
                  <dd><bdi dir="ltr" className="tabular-nums">{formatNumber(activeReading.max, gov ? 3 : 0)}{activeReading.max !== null && ` ${units}`}</bdi></dd>
                </div>
                <div className="flex flex-wrap gap-x-2 text-nights-muted">
                  <dt>{gov ? 'الخلايا ذات البيانات / الإجمالي' : 'التغطية'}</dt>
                  <dd><bdi dir="ltr" className="tabular-nums">{formatCoverage(activeReading, Boolean(gov))}</bdi>
                    {!gov && ` من ${formatNumber(activeReading.total, 0)} خلية داخل سوريا`}</dd>
                </div>
              </dl>}
              <p className="text-xs leading-relaxed text-nights-muted">
                يقيس القمر الصناعي الضوء ليلًا. لا تُظهر الخريطة عدد ساعات وصول الكهرباء إلى المنازل.
              </p>
            </div>
          )}
          {cellCodes && entry && (
            <NightsHistory manifest={nights} entries={entries} codes={cellCodes} current={entry}
              onSelect={(date) => select(date, true)} onCompare={(base) => compare(base, entry)} />
          )}
        </article>

        {current && (
          <NightsYears className={DISCLOSURE_CLASS} manifest={nights} entries={entries} month={current.month} current={current.ym}
            base={reference?.month.ym} gov={gov} grids={grids} offsets={mask} crop={crop} readings={readings} onSelect={select}
            recurrenceGroup={recurrence?.group} onRecurrence={!reference && !recurring && group && group.length >= 2 ? startRecurrence : undefined} />
        )}

        {current && (
          <details className="mt-4 border-b border-border">
            <summary className={DISCLOSURE_CLASS}>بيانات الأشهر</summary>
            {gov && <p className="pb-2 text-sm text-muted-foreground">محافظة {place}. تشير كلمة «تقريبي» إلى القراءات المحسوبة من الشبكة المخزّنة. تُترك القراءات غير المتاحة فارغة.</p>}
            <div className="pb-2">
              <Button type="button" variant="outline" disabled={!readings} onClick={downloadMonths}>تنزيل بيانات الأشهر</Button>
            </div>
            <Table regionLabel="جدول بيانات الأشهر">
              <TableHeader>
                <TableRow>
                  <TableHead scope="col">الشهر</TableHead>
                  <TableHead scope="col">متوسط الإشعاع <bdi dir="ltr">({units})</bdi></TableHead>
                  <TableHead scope="col">الخلايا المضيئة</TableHead>
                  <TableHead scope="col">أعلى قيمة <bdi dir="ltr">({units})</bdi></TableHead>
                  <TableHead scope="col">{gov ? 'الخلايا ذات البيانات / الإجمالي' : 'التغطية'}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {monthlyRows.map(({ entry: item, reading }) => {
                  const { month } = item;
                  return (
                    <TableRow key={month.ym} className={month === current ? 'bg-muted/35' : undefined}>
                      <TableHead scope="row">
                        <button type="button" className="min-h-11 whitespace-nowrap text-primary underline underline-offset-4"
                          aria-current={month === current ? 'date' : undefined}
                          onClick={() => {
                            select(item);
                            dateRef.current?.focus();
                          }}>{monthName(month)}</button>
                      </TableHead>
                      <TableCell><bdi dir="ltr">{formatNumber(reading?.mean, gov ? 4 : 2)}</bdi>
                        {gov && reading?.mean != null && !reading.method && <span className="ms-2 text-xs text-muted-foreground">تقريبي</span>}
                      </TableCell>
                      <TableCell><bdi dir="ltr">{formatLitShare(reading?.lit ?? null, gov ? 2 : 1)}</bdi></TableCell>
                      <TableCell><bdi dir="ltr">{formatNumber(reading?.max, gov ? 3 : 0)}</bdi></TableCell>
                      <TableCell><bdi dir="ltr">{formatCoverage(reading, Boolean(gov))}</bdi></TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </details>
        )}
        <details className="border-b border-border">
          <summary className={DISCLOSURE_CLASS}>المصدر والمنهجية</summary>
          <div className="max-w-prose space-y-2 pb-4 text-sm leading-relaxed text-muted-foreground">
            <p>
              <a href={nights.source.url} className="font-semibold text-primary underline underline-offset-4">{nights.source.name_ar}</a>
              {' · '}<bdi dir="ltr">DOI: {nights.source.doi}</bdi>{' · '}{nights.source.licence_ar}
            </p>
            <p>القمر الصناعي <bdi dir="ltr">{nights.source.satellite ?? 'Suomi NPP'}</bdi> · أداة الرصد <bdi dir="ltr">{nights.source.instrument ?? 'VIIRS'}</bdi></p>
            <p>{nights.method_ar}</p>
            {nights.report && <a className="inline-flex min-h-11 items-center text-primary underline underline-offset-4" href={nights.report.asset} download>تنزيل تقرير إصدار البيانات</a>}
            <p>
              دقة المصدر {nights.source.resolution}. تُعرض البيانات في خلايا تقارب <bdi dir="ltr">{formatNumber(nights.grid.cell_lon, 2)}° × {formatNumber(nights.grid.cell_lat, 2)}°</bdi>.
              {detailManifest && ' تعرض التفاصيل عيّنات شبكة المصدر في أشهر مختارة للسياق البصري. لا تمثّل هذه العيّنات دقة على مستوى الشارع. '}
              تحسب التغطية الخلايا التي تضم عيّنات مقبولة بأعلام الجودة 0 و1 و2، بما فيها العيّنات ضعيفة الجودة والمعبّأة فجواتيًا.
              تُحسب نسبة الخلايا المضيئة من الخلايا ذات البيانات المقبولة، وتُعطى كل خلية الوزن نفسه.
            </p>
            <p>
              تُحسب أرقام المحافظات قبل الترميز عندما تتوفر متوسطات الخلايا الأصلية. وعند استخدام قيم الشبكة المخزّنة، يحسب الحد الأدنى لنسبة الإضاءة الخلايا التي بلغت العتبة يقينًا،
              ويضيف الحد الأعلى الخلايا التي لا تسمح دقّة التخزين بحسم موقعها من العتبة.
            </p>
            <p>
              المقياس اللوني لوغاريتمي وثابت بين <bdi dir="ltr">{min}–{max} {units}</bdi> لجميع الأشهر.
              المصدر <bdi dir="ltr">VIIRS/DNB</bdi> دون دمج مع بيانات <bdi dir="ltr">DMSP</bdi>.
            </p>
          </div>
        </details>
        {share && <NightsShare snapshot={share} manifest={nights} codes={bCodes} reference={aCodes} offsets={mask}
          selectedReading={activeReading} baseReading={baseReading} comparison={comparison} recurrence={recurrence} recurringCells={recurringCells}
          dataError={Boolean(placeError || invalidPair || grid.status === 'fetch-error' || grid.status === 'decode-error')}
          onRetryData={() => {
            if (placeError) setPlaceAttempt((value) => value + 1);
            if (invalidPair || !grids) setAttempt((value) => value + 1);
          }}
          onClose={() => setShare(undefined)} trigger={shareTrigger} />}
      </PageShell>
    </MainLayout>
  );
}
