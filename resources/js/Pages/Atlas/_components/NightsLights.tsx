import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from '@inertiajs/react';
import { Button } from '@/Components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/Components/ui/select';
import { notify } from '@/Lib/notify';
import { copyText } from '@/Lib/copy';
import { useTabList } from '@/Lib/useTabList';
import { GOVERNORATES_BY_ID, governorateOptions } from '@/Domain/geography/governorates';
import { SYRIAN_MONTHS_AR } from '@/Lib/syrian-date';
import { formatNumber } from '@/Lib/number';
import { type NightsDetailManifest } from '../_lib/nightsDetail';
import { fillNightsCopy, nightsCopy } from '../_lib/nightsCopy';
import { useNightsDetail } from '../_lib/useNightsDetail';
import { loadQuality, loadRegionalEvidence, loadThresholds, nightsEvidence, registerNightsGrid } from '../_lib/nightsEvidence';
import { useNightsEvidence } from '../_lib/useNightsEvidence';
import { NightsCanvas } from './NightsCanvas';
import { NightsChangeLegend, NightsDateSelect, NightsPairReadings, NightsSplitControls, formatLitShare } from './NightsComparison';
import { NightsTimeline, nightsControl } from './NightsTimeline';
import { NightsRadianceLegend } from './NightsRadianceLegend';
import { NightsReadout } from './NightsReadout';
import { NightsMore } from './NightsMore';
import { NightsStage, themedControl } from './NightsStage';
import { downloadNightsCsv, nightsCsv, nightsMonthlyRows } from '../_lib/nightsCsv';
import { NightsCellReading, NightsHistory } from './NightsHistory';
import { cellSeries, cellValue, nightsCellAt, nightsCellBox } from '../_lib/nightsHistory';
import { NightsRecurrenceLegend, NightsRecurrenceSummary, nightsYearSpan } from './NightsRecurrence';
import { recurrenceCells, recurrenceCounts, type RecurrenceClass } from '../_lib/nightsRecurrence';
import { NIGHTS_MODES, nightsModeOf, type NightsMode } from '../_lib/nightsMode';
import { invertPlaces } from '../_lib/nightsHover';
import { topRegions } from '../_lib/nightsTop';
import { NIGHTS_ANCHORS, NIGHTS_NATIONAL_CROP } from '../_lib/nightsMap';
import { loadNightsPlaces, maskNightCodes, nationalReading, regionalReadingsForMonth, regionalSeries } from '../_lib/nightsPlaces';
import { codesForMonth, decodeGrids, monthName, nearestNightsMonthOfYear, nightsMonthGroup, nightsTimeline, type NightsManifest, type NightsSeries, type NightsTimelineEntry } from '../_lib/nights';

import {
  NIGHTS_COMPARISON_VIEWS, NIGHTS_DEFAULT_SPLIT, compareNights, defaultReference,
  nightsShareUrl, restoreNightsSelection, shareNightsParams, thresholdBins, updateNightsUrl,
  type NightIsolation, type NightsComparisonView, type NightsSelection,
} from '../_lib/nightsComparison';

const PLAYBACK_MS = 360;
const SINGLE_VIEW = { view: 'single', split: NIGHTS_DEFAULT_SPLIT, playing: false } as const;
type PageSelection = NightsSelection & { playing: boolean };
const places = governorateOptions();
const regionNames = new Map(places.map(({ value, label }) => [value, label]));
const textButton = 'inline-flex min-h-11 items-center text-sm font-semibold text-nights-accent underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-nights-accent disabled:opacity-50';

type GridState =
  | { status: 'loading' | 'fetch-error' | 'decode-error' | 'empty'; grids: null }
  | { status: 'painting' | 'ready' | 'render-error'; grids: Uint8Array };

export interface NightsLightsProps {
  nights: NightsManifest;
  detail?: NightsDetailManifest | null;
  seriesOptions?: { id: NightsSeries; satellite: string }[];
  unavailableSeries?: boolean;
  focusTab?: boolean;
  /** Opens one of the views that are not part of this record. */
  onLeave?: (mode: 'sky' | 'returned', gov?: string) => void;
  onGovChange?: (gov?: string) => void;
}

/** Light over time, two months compared, and the recurring-light study. One satellite record at a time. */
export default function NightsLights({ nights, detail, seriesOptions = [], unavailableSeries, focusTab, onLeave, onGovChange }: NightsLightsProps) {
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
  const [selectionNote, setSelectionNote] = useState(unavailableSeries ? nightsCopy.seriesUnavailable : '');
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
  const [announcement, setAnnouncement] = useState('');
  const dateRef = useRef<HTMLHeadingElement>(null);
  const [cell, setCell] = useState<{ digest: string; offset: number }>();
  const [cellAnnouncement, setCellAnnouncement] = useState('');
  const inspectionTrigger = useRef<HTMLButtonElement>(null);
  const placePickerRef = useRef<HTMLButtonElement>(null);

  const selectedIndex = entries.findIndex(({ month }) => month.ym === selection.month);
  const index = selectedIndex < 0 ? Math.max(0, entries.length - 1) : selectedIndex;
  const entry = entries[index];
  const current = entry?.month;
  const reference = entries.find(({ month }) => month.ym === selection.base);
  const recurring = selection.view === 'recurrence';
  const mode = nightsModeOf(selection.view);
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
  const recurrenceAvailable = Boolean(group && group.length >= 2);
  const canUseRecurrence = Boolean(recurring && group?.every(({ entry }) => entry && evidence?.dates.includes(entry.month.ym)));
  const canUsePair = Boolean(change && current && reference && evidence?.dates.includes(current.ym) && evidence.dates.includes(reference.month.ym));
  const wantThresholds = canUsePair || canUseRecurrence;
  const thresholdRequest = useMemo(() => wantThresholds && evidence && grids
    ? () => loadThresholds(grids, evidence, nights) : undefined, [wantThresholds, evidence, grids, nights]);
  const thresholdState = useNightsEvidence(thresholdRequest);
  const thresholds = thresholdState?.data;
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
    if (anchor) return fillNightsCopy(nightsCopy.cellLabelNear, { place: anchor.nameAr });
    const box = nightsCellBox(nights.grid, offset);
    const { west, east, north, south, frame_width, frame_height } = nights.grid;
    const lon = west + (box.x + box.w / 2) / frame_width * (east - west);
    const lat = north - (box.y + box.h / 2) / frame_height * (north - south);
    return fillNightsCopy(nightsCopy.cellLabelCoord, { lat: formatNumber(lat, 2), lon: formatNumber(lon, 2) });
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
    setCellAnnouncement(fillNightsCopy(nightsCopy.cellReadingSummary, {
      label: cellLabel(offset), date: monthName(date.month), value: `${cellValue(code, nights)}${units}`,
    }));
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
  const yearly = useMemo(() => {
    if (!entry || !readings) return;
    const previous = entries.find(({ month }) => month.year === entry.month.year - 1 && month.month === entry.month.month);
    const previousReading = previous ? readings[previous.gridIndex] : undefined;
    const currentReading = readings[entry.gridIndex];
    if (currentReading?.mean == null || previousReading?.mean == null || previousReading.mean === 0) return;
    return {
      percent: (currentReading.mean - previousReading.mean) / previousReading.mean * 100,
      month: monthName(previous!.month),
    };
  }, [entries, entry, readings]);
  const byCell = useMemo(() => placeIndex?.grid === nights.grid ? invertPlaces(placeIndex.offsets) : undefined, [nights.grid, placeIndex]);
  const regionalReadings = useMemo(() => grids && placeIndex?.grid === nights.grid && bIndex !== undefined
    ? regionalReadingsForMonth(grids, nights, bIndex, placeIndex.offsets) : undefined,
  [bIndex, grids, nights, placeIndex]);
  const top = useMemo(() => regionalReadings ? topRegions(regionalReadings, regionNames, 5) : [], [regionalReadings]);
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
  const { units } = nights.source;
  const scopeLabel = gov && place
    ? fillNightsCopy(nightsCopy.readoutScopePlace, { place })
    : nightsCopy.readoutScopeAll;
  const mapLoading = grid.status === 'loading' || grid.status === 'painting' || Boolean(gov && !offsets);
  const summary = entry ? describeReading(entry) : '';

  function describeReading(date: NightsTimelineEntry) {
    const reading = readings?.[date.gridIndex];
    const label = `${place ?? nightsCopy.scopeAllShort}، ${monthName(date.month)}`;
    if (reading?.mean == null) return fillNightsCopy(nightsCopy.readingSummaryNoData, { label });
    return fillNightsCopy(nightsCopy.readingSummary, {
      label,
      mean: formatNumber(reading.mean, gov ? 4 : 2),
      units: nights.source.units_ar,
      lit: reading.lit ? formatLitShare(reading.lit, gov ? 2 : 1) : '—',
    });
  }
  useEffect(() => {
    if (urlRead) return;
    const restored = restoreNightsSelection(new URLSearchParams(window.location.search), entries, nights.skipped_months, series);
    if (restored.hasSelection) {
      setSelection({ ...restored.selection, playing: false });
      onGovChange?.(restored.selection.gov);
      setWriteSelection(true);
    }
    if (restored.unavailable) {
      setSelectionNote((note) => [note, nightsCopy.monthUnavailable].filter(Boolean).join(' '));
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
  }, [selection.view, selection.base]);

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
    onGovChange?.(gov);
    setWriteSelection(true);
    setIsolation(undefined);
    setRecurrenceIsolation(undefined);
    setSelectionNote('');
    setAnnouncement('');
  }, [onGovChange]);

  useEffect(() => {
    if (!gov && !inspecting) return;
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
  }, [gov, inspecting, selectPlace]);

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
    if (month !== current?.ym) returnToOverview(nightsCopy.noteMonthOverview);
    if (recurring) {
      finishRecurrence(entry);
      return;
    }
    if (month === selection.base) {
      if (document.activeElement?.id === 'nights-selected') pendingFocus.current = 'nights-date';
      setSelection({ ...single, month, gov });
      setSelectionNote(nightsCopy.noteCompareSame);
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
    returnToOverview(nightsCopy.noteRecurrenceOverview);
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
      returnToOverview(nightsCopy.notePlaybackOverview);
      setAnnouncement('');
      setCellAnnouncement('');
      setWriteSelection(true);
      setSelectionNote('');
      setSelection({ ...single, gov, month: (entry === newest ? entries[0] : entry).month.ym, playing: true });
    }
  }

  function compare(a: NightsTimelineEntry, b: NightsTimelineEntry) {
    returnToOverview(nightsCopy.noteCompareOverview);
    setCell(undefined);
    setCellAnnouncement('');
    setWriteSelection(true);
    setAnnouncement('');
    setSelectionNote('');
    setIsolation(undefined);
    setSelection({ series, month: b.month.ym, base: a.month.ym, view: 'swipe', split: NIGHTS_DEFAULT_SPLIT, playing: false, gov });
  }

  const setSplit = useCallback((split: number) => {
    setSelection((active) => active.split === split ? active : { ...active, split });
  }, []);

  const invalidPair = Boolean(aCodes && bCodes && !comparison);
  const mapError = grid.status === 'fetch-error' ? nightsCopy.mapErrorFetch
    : grid.status === 'decode-error' ? nightsCopy.mapErrorDecode
    : grid.status === 'render-error' ? nightsCopy.mapErrorRender
    : placeError ? nightsCopy.mapErrorPlace
    : invalidPair ? nightsCopy.mapErrorPair : null;

  function downloadMonths() {
    const file = nightsCsv(monthlyRows, nights, gov);
    if (!file) return;
    returnToOverview(nightsCopy.noteCsvOverview);
    try {
      downloadNightsCsv(file);
    } catch {
      notify.error(nightsCopy.detailError);
    }
  }

  function changeMode(next: NightsMode) {
    if (next === 'sky' || next === 'returned') {
      onLeave?.(next, gov);
      return;
    }
    if (next === mode && !recurring) return;
    setWriteSelection(true);
    if (next === 'light') {
      returnToOverview(nightsCopy.noteOverview);
      setIsolation(undefined);
      setRecurrenceIsolation(undefined);
      setDragging(false);
      returnMonth.current = undefined;
      setSelection({ ...single, month: current?.ym, gov });
      return;
    }
    if (next === 'change') {
      if (!entry || entries.length < 2) return;
      const base = reference ?? defaultReference(entries, entry);
      if (!base) return;
      setIsolation(undefined);
      setRecurrenceIsolation(undefined);
      returnMonth.current = undefined;
      if (reference) setSelection({ ...selection, view: 'change', playing: false });
      else compare(base, entry);
    }
  }

  const hoverConfig = !recurring && !mapError && bCodes && byCell && cellMask.size
    ? {
        codes: bCodes,
        mask: cellMask,
        byCell,
        compare: change && aCodes && reference ? { codes: aCodes, month: monthName(reference.month) } : undefined,
      }
    : undefined;
  const playback = selection.playing && current
    ? { month: monthName(current), percent: entries.length > 1 ? index / (entries.length - 1) * 100 : 100 }
    : undefined;

  const status = mapError ? undefined : mapLoading ? nightsCopy.loadingMonths : undefined;
  const map = current && (
    <section aria-label={nightsCopy.mapLabel}>
      {!recurring && <p className="sr-only">{summary}</p>}
      {reference && (
        <div className="mb-3 flex flex-wrap items-center gap-2">
            <NightsDateSelect id="nights-base" label={nightsCopy.referenceDate} entries={entries} value={reference.month.ym} disabledMonth={current.ym}
              onSelect={(base) => {
                setIsolation(undefined);
                setSelectionNote('');
                setSelection({ ...selection, base: base.month.ym });
              }} />
            <NightsDateSelect id="nights-selected" label={nightsCopy.selectedDate} entries={entries} value={current.ym} onSelect={select} />
            <button type="button" className={nightsControl + ' px-3'} onClick={() => {
              setIsolation(undefined);
              setSelection({ ...selection, month: reference.month.ym, base: current.ym });
            }}>{nightsCopy.swapMonths}</button>
        </div>
      )}
      {reference && (
        <div {...tabs.tabListProps} aria-label={nightsCopy.comparisonGroup} className="mb-2 flex flex-wrap gap-2">
          <button type="button" {...tabs.tabProps('swipe')} className={nightsControl + ' px-3 aria-selected:border-nights-accent aria-selected:text-nights-accent'}>{nightsCopy.compareSwipe}</button>
          <button type="button" {...tabs.tabProps('change')} className={nightsControl + ' px-3 aria-selected:border-nights-accent aria-selected:text-nights-accent'}>{nightsCopy.compareChange}</button>
        </div>
      )}
      <div {...(reference ? tabs.panelProps(view) : {})} className="rounded-lg focus-visible:outline-2 focus-visible:outline-nights-accent">
        {reference && !change && (
          <div className="mb-1 flex flex-wrap justify-between gap-x-4 text-sm">
            <span>{monthName(reference.month)}</span>
            <span>{monthName(current)}</span>
          </div>
        )}
        <NightsCanvas manifest={nights} detail={detailPlane} onDetailError={fine.renderError}
          codes={mapError ? undefined : recurring ? recurringCells : change ? comparison?.cells : bCodes}
          reveal={reference && view === 'swipe' ? { codes: mapError ? undefined : aCodes, split: selection.split, onSplit: setSplit, onDragging: setDragging } : undefined}
          mode={recurring ? 'recurrence' : change ? 'change' : 'radiance'} isolation={recurring ? recurrenceIsolation : isolation} gov={gov} offsets={mask} crop={crop}
          probe={cellOffset !== undefined ? { offset: cellOffset, mask: cellMask, onChoose: chooseCell } : undefined}
          qualityOffsets={showQualityMarks ? quality?.data?.noGood : undefined}
          hover={hoverConfig} playback={playback}
          onPlace={selectPlace} onStatus={onRasterStatus} overlay={(status || mapError) && (
            <div className="absolute inset-x-2 top-2 z-10 mx-auto flex w-fit max-w-[calc(100%_-_1rem)] flex-wrap items-center justify-center gap-2 rounded-lg bg-nights-raised px-3 py-1 text-sm">
              <p role="status">{mapError ?? status}</p>
              {mapError && (
                <button type="button" className={nightsControl} onClick={() => {
                  if (placeError) setPlaceAttempt((value) => value + 1);
                  else if (grid.status === 'render-error') setGrid({ status: 'painting', grids: grid.grids });
                  else setAttempt((value) => value + 1);
                }}>{nightsCopy.retry}</button>
              )}
            </div>
          )} />
        {!change && !recurring && <NightsRadianceLegend manifest={nights} />}
        {reference && view === 'swipe' && <NightsSplitControls split={selection.split} onSplit={setSplit} onDragging={setDragging} />}
        {change && (
          <NightsChangeLegend result={comparison} units={units} isolation={isolation} onIsolate={setIsolation}
            place={place} baseLabel={reference ? monthName(reference.month) : ''} selectedLabel={monthName(current)} />
        )}
        <p role={fine.state?.status === 'error' ? undefined : 'status'} className={fine.state || detailNote ? 'mt-1 text-sm' : 'sr-only'}>
          {fine.state?.status === 'loading' ? nightsCopy.detailLoading
            : fine.state?.status === 'error' ? nightsCopy.detailError
            : detailPlane ? nightsCopy.detailActive : detailNote}
        </p>
        {!reference && !recurring && (
          <div className="flex flex-wrap items-center gap-x-6">
            {detailMonth && (
              <button type="button" className={textButton} disabled={grid.status !== 'ready' || Boolean(mapError)}
                onClick={() => {
                  if (fine.state?.status === 'ready' || fine.state?.status === 'loading') {
                    returnToOverview(nightsCopy.detailReturned);
                  } else {
                    pause();
                    setDetailNote('');
                    setQualityMarked(false);
                    fine.open();
                  }
                }}>
                {fine.state?.status === 'ready' ? nightsCopy.detailBack
                  : fine.state?.status === 'loading' ? nightsCopy.detailCancel
                  : fine.state?.status === 'error' ? nightsCopy.detailRetry
                  : <span>{nightsCopy.detailFine} ({fillNightsCopy(nightsCopy.detailSize, { count: formatNumber(detailMonth.bytes / 1024, 0) })})</span>}
              </button>
            )}
            {!gov && (
              <button ref={inspectionTrigger} type="button" className={textButton}
                disabled={initialCell === undefined || grid.status !== 'ready'}
                onClick={() => {
                  if (inspecting) exitInspection();
                  else if (initialCell !== undefined) {
                    returnToOverview(nightsCopy.inspectNote);
                    setSelection((active) => ({ ...active, playing: false }));
                    setAnnouncement('');
                    chooseCell(initialCell);
                  }
                }}>{inspecting ? nightsCopy.exploreEnd : nightsCopy.explore}</button>
            )}
            <button type="button" className={textButton} onClick={() => void copyText(nightsShareUrl(window.location.origin, selection))}>
              {inspecting ? nightsCopy.copyMapLink : nightsCopy.copyLink}
            </button>
          </div>
        )}
      </div>
      {reference && <div {...tabs.panelProps(view === 'swipe' ? 'change' : 'swipe')} hidden />}
    </section>
  );

  const side = (
    <>
      {recurrence ? (
        <>
          <h2 id="nights-date" ref={dateRef} tabIndex={-1} className="sz-nights-date text-2xl font-bold leading-tight text-foreground">{nightsCopy.recurrenceTitle}</h2>
          <NightsRecurrenceSummary reading={recurrence} source={nights.source} />
          <NightsRecurrenceLegend reading={recurrence} isolation={recurrenceIsolation} onIsolate={setRecurrenceIsolation} />
        </>
      ) : reference && current ? (
        <section aria-labelledby="nights-date" className="space-y-3">
          <div>
            <h2 id="nights-date" ref={dateRef} tabIndex={-1} className="sz-nights-date text-2xl font-bold leading-tight text-foreground">
              {fillNightsCopy(nightsCopy.pairHeading, { from: monthName(reference.month), to: monthName(current) })}
            </h2>
            <p className="text-sm text-muted-foreground">{scopeLabel}</p>
          </div>
          {readings && (
            <NightsPairReadings a={baseReading} b={activeReading} units={units} regional={Boolean(gov)}
              differentFootprints={comparison?.differentFootprints ?? (!gov && (reference.month.valid_share < 1 || current.valid_share < 1))}
              baseLabel={monthName(reference.month)} selectedLabel={monthName(current)} />
          )}
          <p className="text-xs leading-relaxed text-muted-foreground">{nightsCopy.notHours}</p>
        </section>
      ) : (
        <>
          <h2 id="nights-date" ref={dateRef} tabIndex={-1} className="sz-nights-date text-3xl font-bold leading-tight text-foreground">
            {current ? monthName(current) : nightsCopy.noMonths}
          </h2>
          {current && (
            <NightsReadout reading={activeReading} scopeLabel={scopeLabel} units={units} gov={Boolean(gov)} yearly={yearly}
              top={gov ? [] : top} onPickRegion={selectPlace} loading={mapLoading} />
          )}
        </>
      )}
      {current && !recurring && place && (
        <div className="space-y-2 border-t border-border pt-3 text-sm text-muted-foreground">
          <p>{activeReading?.method === 'prequantized_grid' ? nightsCopy.placeMethodExact : nightsCopy.placeMethodApprox}</p>
          {offsets && <p>{fillNightsCopy(gov === 'damascus' ? nightsCopy.placeDamascus : nightsCopy.placeCells, { count: formatNumber(offsets.length, 0) })}</p>}
          {!mapError && (!offsets || !grids) && <p role="status">{fillNightsCopy(nightsCopy.placeLoading, { place })}</p>}
          {(activeReading?.valid === 0 || baseReading?.valid === 0 || (!grids && mapError)) && <p>{nightsCopy.placeNoReadings}</p>}
          <div className="flex flex-wrap items-center gap-2 pt-1">
            <Button type="button" variant="outline" size="sm" className="min-h-11 sm:min-h-9" onClick={() => {
              selectPlace();
              placePickerRef.current?.focus();
            }}>{nightsCopy.placeAll}</Button>
            <Button asChild variant="ghost" size="sm" className="min-h-11 sm:min-h-9">
              <a href={`/atlas?f=${gov}&u=gov%3A${gov}`}>{nightsCopy.placeAtlasLink}</a>
            </Button>
          </div>
        </div>
      )}
      <p role="status" className="sr-only">{cellAnnouncement}</p>
      {cellOffset !== undefined && entry && cellCodes && (
        <NightsCellReading label={cellLabel(cellOffset)} code={cellCodes[entry.gridIndex]} manifest={nights} current={entry}
          offset={cellOffset} mask={cellMask} anchors={anchors} onChoose={chooseCell} />
      )}
    </>
  );

  return (
    <>
      <NightsStage mode={mode} modes={NIGHTS_MODES.filter((id) => id === 'light' || (id === 'change' ? entries.length > 1 : onLeave))}
        onMode={changeMode} focusTab={focusTab && urlRead} gov={gov} onGov={selectPlace} govRef={placePickerRef} map={map} side={side}
        tools={seriesOptions.length > 1 && (
          <nav aria-label={nightsCopy.seriesGroup} className="flex flex-wrap gap-1.5">
            {seriesOptions.map(({ id, satellite }) => id === series ? (
              <span key={id} aria-current="true" className={themedControl + ' inline-flex items-center border-primary bg-primary/10 font-semibold text-primary'}><bdi dir="ltr">{satellite}</bdi></span>
            ) : (
              <Link key={id} href={`/atlas/nights?${shareNightsParams({ ...single, series: id, month: current?.ym, gov })}`} className={themedControl + ' inline-flex items-center hover:bg-muted/60'}>
                <bdi dir="ltr">{satellite}</bdi>
              </Link>
            ))}
          </nav>
        )}>
        <p role="status" className="sr-only">{announcement}</p>
        <p role="status" className={selectionNote ? 'mb-2 text-sm' : 'sr-only'}>{selectionNote}</p>
        {reference && current && (
          <div className="mb-3 flex flex-wrap items-center gap-x-6">
            {sampleA && sampleB && (selection.base !== sampleA.month.ym || selection.month !== sampleB.month.ym) && (
              <button type="button" className={textButton} onClick={() => {
                // This button leaves once its months are chosen.
                pendingFocus.current = 'nights-date';
                compare(sampleA, sampleB);
              }}>
                {fillNightsCopy(nightsCopy.compareSample, { from: monthName(sampleA.month), to: monthName(sampleB.month) })}
              </button>
            )}
            <button type="button" className={textButton} onClick={() => void copyText(nightsShareUrl(window.location.origin, selection))}>{nightsCopy.copyLink}</button>
          </div>
        )}
        {recurrence ? (
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-nights-border pt-3">
            <div className="flex flex-wrap items-center gap-2 text-sm text-nights-muted">
              <label htmlFor="nights-recurrence-month">{nightsCopy.recurrenceMonthLabel}</label>
              <Select value={String(recurrence.month)} onValueChange={(value) => changeRecurrenceMonth(Number(value))}>
                <SelectTrigger id="nights-recurrence-month" className="h-11 w-auto min-w-[9rem] border-nights-border bg-nights-raised text-nights-ink focus:ring-nights-accent sm:h-9">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {recurrenceOptions.map(({ month, label, available, group: optionGroup }) => (
                    <SelectItem key={month} value={String(month)} disabled={!available || optionGroup.length < 2}>{label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <p className="text-sm text-nights-muted">{nightsYearSpan(recurrence.group)}</p>
            <button type="button" className={nightsControl + ' px-3'} onClick={() => finishRecurrence()}>{nightsCopy.recurrenceExit}</button>
            <button type="button" className={textButton} onClick={() => void copyText(nightsShareUrl(window.location.origin, selection))}>{nightsCopy.copyLink}</button>
          </div>
        ) : (
          <NightsTimeline entries={entries} index={index} reference={reference} means={regionalMeans} units={units} playing={selection.playing}
            canPlay={canPlay} onPlay={togglePlayback} onScrub={pause} onSelect={select} />
        )}
        {cellCodes && entry && (
          <NightsHistory manifest={nights} entries={entries} codes={cellCodes} current={entry}
            onSelect={(date) => select(date, true)} onCompare={(base) => {
              pendingFocus.current = 'nights-date';
              compare(base, entry);
            }} />
        )}
      </NightsStage>

      <NightsMore manifest={nights} rows={monthlyRows} place={place} current={current} hasDetail={Boolean(detailManifest)} canDownload={Boolean(readings)}
        onDownload={downloadMonths}
        onSelectMonth={(item) => {
          select(item);
          dateRef.current?.focus();
        }}
        years={current && {
          entries, month: current.month, current: current.ym, base: reference?.month.ym, gov, grids, offsets: mask, crop, readings, onSelect: select,
          recurrenceGroup: recurrence?.group, onRecurrence: !reference && recurrenceAvailable && !recurring ? startRecurrence : undefined,
        }}
        quality={showQuality && current ? {
          date: monthName(current), data: quality?.data, gov, open: qualityOpen,
          loading: Boolean(qualityAvailable && !quality?.failed && !selection.playing &&
            (qualityRequest || grid.status === 'loading' || (grids && !placeError && !placeOffsets))),
          affectedCount, playing: selection.playing, canMark: grid.status === 'ready' && !mapError, marked: showQualityMarks,
          onOpen: (open) => {
            setQualityOpen(open);
            if (!open) setQualityMarked(false);
          },
          onMark: () => {
            returnToOverview(nightsCopy.noteOverview);
            setQualityMarked((marked) => !marked);
          },
        } : undefined} />
    </>
  );
}
