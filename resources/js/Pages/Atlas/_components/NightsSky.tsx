import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from '@inertiajs/react';
import { AlertTriangle, ChevronDown, Copy, ExternalLink, LocateFixed, X } from 'lucide-react';
import { Alert, AlertDescription, AlertTitle } from '@/Components/ui/alert';
import { Button } from '@/Components/ui/button';
import { api as placesApi } from '@/Domain/places/api';
import { CATEGORY_LABELS } from '@/Domain/places/categories';
import type { PlaceCategory } from '@/Domain/places/types';
import { GOVERNORATES, GOVERNORATES_BY_ID } from '@/Domain/geography/governorates';
import { gpsAvailable, resolveGps } from '@/Domain/location/location';
import { copyText } from '@/Lib/copy';
import { notify } from '@/Lib/notify';
import { formatNumber } from '@/Lib/number';
import { project } from '../_lib/geometry';
import { monthName, type NightsManifest } from '../_lib/nights';
import { fillNightsCopy, nightsCopy } from '../_lib/nightsCopy';
import { loadNightsPlaces } from '../_lib/nightsPlaces';
import {
  compassAr, distanceKm, loadSky, NIGHTS_SKY, parseSkyPoint, SKY_CITIES, SKY_CLASSES, skyCellAt, skyCellCentre, skyReading, skyUrl,
  type SkyClass, type SkyPlanes, type SkyReading,
} from '../_lib/nightsSky';
import { NightsMoon } from './NightsMoon';
import { NightsSkyMap } from './NightsSkyMap';
import { NightsStage, type NightsStageProps } from './NightsStage';
import { nightsControl } from './NightsTimeline';

const CLASS_COPY: Record<SkyClass, { name: string; means: string }> = {
  'sky-pristine': { name: nightsCopy.skyClassPristine, means: nightsCopy.skyMeansPristine },
  'sky-dark': { name: nightsCopy.skyClassDark, means: nightsCopy.skyMeansDark },
  'sky-fair': { name: nightsCopy.skyClassFair, means: nightsCopy.skyMeansFair },
  'sky-bright': { name: nightsCopy.skyClassBright, means: nightsCopy.skyMeansBright },
  'sky-city': { name: nightsCopy.skyClassCity, means: nightsCopy.skyMeansCity },
};
const PHOTO_CATEGORIES: readonly PlaceCategory[] = ['historical', 'natural', 'viewpoint'];
const PLACES_STEP = 9;
/** A spot closer than this to a city we know is described by that city. */
const NEAR_KM = 30;
/** Closer than this, the light is the place's own. */
const HERE_KM = 8;

interface Spot {
  offset: number;
  lat: number;
  lng: number;
  name: string;
  placeId?: number;
  /** Found by the device. It stays out of the address, which reaches the server. */
  own?: boolean;
}

interface SkyPlace extends SkyReading {
  id: number;
  name: string;
  kind: string;
  lat: number;
  lng: number;
}

function Swatch({ category }: { category: SkyClass }) {
  return <span aria-hidden="true" className="size-3.5 shrink-0 rounded-sm border border-border" style={{ backgroundColor: `hsl(var(--nights-${category}))` }} />;
}

function spotName(point: { lat: number; lng: number }) {
  let best = { name: '', km: Infinity };
  for (const city of SKY_CITIES) {
    const km = distanceKm(point, city);
    if (km < best.km) best = { name: city.name, km };
  }
  return best.km <= NEAR_KM
    ? fillNightsCopy(nightsCopy.skyNear, { place: best.name })
    : fillNightsCopy(nightsCopy.cellLabelCoord, { lat: formatNumber(point.lat, 2), lon: formatNumber(point.lng, 2) });
}

function ratioText(ratio: number) {
  if (ratio >= 2) return fillNightsCopy(nightsCopy.skyRatioTimes, { times: formatNumber(ratio, ratio < 10 ? 1 : 0) });
  const percent = Math.round(ratio * 100);
  return percent < 1 ? fillNightsCopy(nightsCopy.skyRatioLow, { percent: 1 }) : fillNightsCopy(nightsCopy.skyRatioPercent, { percent });
}

function sourceText(source: SkyReading['source']) {
  if (!source) return nightsCopy.skySourceNone;
  const { name, share, km, bearing } = source;
  if (km < HERE_KM) {
    if (!name) return nightsCopy.skyOtherHere;
    return fillNightsCopy(share >= 50 ? nightsCopy.skyCityMost : nightsCopy.skyCityHere, { city: name });
  }
  const away = { direction: compassAr(bearing), km: Math.round(km) };
  return name ? fillNightsCopy(nightsCopy.skyCityAway, { city: name, ...away }) : fillNightsCopy(nightsCopy.skyOtherAway, away);
}

/** Where the sky is dark enough to photograph, and when the Moon leaves it dark. */
export function NightsSky({ nights, ready, gov, onGov, ...stage }: Pick<NightsStageProps, 'gov' | 'onGov' | 'onMode' | 'focusTab'> & {
  nights: NightsManifest;
  /** The address has been read and it does name this view, so its data is worth fetching. */
  ready: boolean;
}) {
  const [planes, setPlanes] = useState<SkyPlanes>();
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [spot, setSpot] = useState<Spot>();
  const [locating, setLocating] = useState(false);
  const [raw, setRaw] = useState<{ id: number; name: string; category: PlaceCategory; lat: number; lng: number }[]>();
  const [placesFailed, setPlacesFailed] = useState(false);
  const [region, setRegion] = useState<{ gov: string; cells: ReadonlySet<number> }>();
  const [limit, setLimit] = useState(PLACES_STEP);

  useEffect(() => {
    if (!ready) return;
    let active = true;
    setFailed(false);
    loadSky().then((loaded) => active && setPlanes(loaded), () => active && setFailed(true));
    return () => { active = false; };
  }, [ready, attempt]);

  useEffect(() => {
    if (!ready) return;
    let active = true;
    setPlacesFailed(false);
    placesApi.mapData().then(({ features }) => {
      if (!active) return;
      setRaw(features.filter(({ properties }) => PHOTO_CATEGORIES.includes(properties.category)).map(({ geometry, properties }) => ({
        id: properties.id, name: properties.name, category: properties.category, lat: geometry.coordinates[1], lng: geometry.coordinates[0],
      })));
    }, () => active && setPlacesFailed(true));
    return () => { active = false; };
  }, [ready, attempt]);

  // Only a chosen governorate needs the map from cells to governorates.
  useEffect(() => {
    setLimit(PLACES_STEP);
    if (!gov) return;
    let active = true;
    loadNightsPlaces(nights.grid, attempt > 0).then((offsets) => active && setRegion({ gov, cells: new Set(offsets.get(gov)) }), () => active && setPlacesFailed(true));
    return () => { active = false; };
  }, [gov, nights.grid, attempt]);

  const places = useMemo(() => {
    if (!planes || !raw || (gov && region?.gov !== gov)) return;
    const rows: SkyPlace[] = [];
    for (const place of raw) {
      const at = project(place.lng, place.lat);
      const offset = skyCellAt(planes, at.x, at.y);
      if (offset === undefined || (gov && !region?.cells.has(offset))) continue;
      const { category, ...rest } = place;
      rows.push({ ...rest, ...skyReading(planes, offset, place), kind: CATEGORY_LABELS[category] });
    }
    return rows.sort((a, b) => a.ratio - b.ratio || a.name.localeCompare(b.name, 'ar'));
  }, [planes, raw, gov, region]);

  // A location request can outlive the choice it was made for, or the view itself.
  const request = useRef(0);
  useEffect(() => () => { request.current += 1; }, []);

  function choose(next: Spot | undefined) {
    request.current += 1;
    setLocating(false);
    setSpot(next);
    const url = skyUrl(window.location.href, { gov, point: next?.own ? undefined : next });
    window.history.replaceState(window.history.state, '', url);
  }

  const spotAt = useCallback((point: { lat: number; lng: number }, name?: string): Spot | undefined => {
    if (!planes) return;
    const at = project(point.lng, point.lat);
    const offset = skyCellAt(planes, at.x, at.y);
    return offset === undefined ? undefined : { ...point, offset, name: name ?? spotName(point) };
  }, [planes]);

  // A shared link names its spot; it can only be read once the map is here.
  const [linkRead, setLinkRead] = useState(false);
  useEffect(() => {
    if (linkRead || !planes) return;
    const point = parseSkyPoint(new URLSearchParams(window.location.search).get('at'));
    if (point) setSpot(spotAt(point));
    setLinkRead(true);
  }, [linkRead, planes, spotAt]);

  async function locate() {
    const id = request.current += 1;
    setLocating(true);
    try {
      const { lat, lon } = await resolveGps();
      if (id !== request.current) return;
      const found = spotAt({ lat, lng: lon }, nightsCopy.skyMyPlace);
      if (found) choose({ ...found, own: true });
      else notify.info(nightsCopy.skyLocateOutside);
    } catch (error) {
      if (id === request.current) notify.error(error instanceof Error ? error.message : nightsCopy.skyLocateOutside);
    } finally {
      if (id === request.current) setLocating(false);
    }
  }

  function showPlace(id: number) {
    const place = places?.find((row) => row.id === id);
    if (place) choose({ offset: place.offset, lat: place.lat, lng: place.lng, name: place.name, placeId: id });
  }

  function changeGov(next?: string) {
    request.current += 1;
    setLocating(false);
    setSpot(undefined);
    onGov(next);
  }

  const home = GOVERNORATES_BY_ID[gov ?? 'damascus'] ?? GOVERNORATES[0];
  // The class shares of what the picker shows: the governorate once its cells are here, Syria until then.
  const cells = gov && planes && region?.gov === gov ? region.cells : undefined;
  const shares = useMemo(() => {
    const counts = cells && planes ? SKY_CLASSES.map(() => 0) : NIGHTS_SKY.class_counts;
    if (cells && planes) for (const offset of cells) if (planes.classes[offset] < counts.length) counts[planes.classes[offset]] += 1;
    const total = counts.reduce((sum, count) => sum + count, 0);
    return counts.map((count) => count / total * 100);
  }, [cells, planes]);
  const areaName = cells ? fillNightsCopy(nightsCopy.scopeGovernorate, { place: home.nameAr }) : nightsCopy.skySyria;
  const reading = planes && spot && skyReading(planes, spot.offset, spot);
  const homeAt = project(home.lng, home.lat);
  const source = reading?.source && reading.source.km >= HERE_KM ? reading.source : undefined;
  const onMapError = useCallback(() => setFailed(true), []);

  return (
    <>
      <NightsStage {...stage} mode="sky" gov={gov} onGov={changeGov}
        map={(
          <div className="relative">
            <NightsSkyMap key={attempt} planes={planes} gov={gov} pins={places ?? []} spot={spot} source={source}
              start={planes && skyCellAt(planes, homeAt.x, homeAt.y)}
              onCell={(offset) => {
                const { lat, lng } = skyCellCentre(offset);
                choose({ offset, lat, lng, name: spotName({ lat, lng }) });
              }}
              onPin={showPlace} onError={onMapError} />
            {(failed || !planes) && (
              <div className="absolute inset-x-2 top-2 z-10 mx-auto flex w-fit flex-wrap items-center gap-2 rounded-lg bg-nights-raised px-3 py-1 text-sm">
                <p role="status">{failed ? nightsCopy.skyError : nightsCopy.skyLoading}</p>
                {failed && <button type="button" className={nightsControl} onClick={() => setAttempt((value) => value + 1)}>{nightsCopy.retry}</button>}
              </div>
            )}
          </div>
        )}
        side={(
          <>
            <section aria-labelledby="nights-sky-answer" className="min-w-0">
              <div role="status">
                <h2 id="nights-sky-answer" className="text-sm font-medium text-muted-foreground">{spot ? spot.name : nightsCopy.skyPickTitle}</h2>
                {reading ? (
                  <>
                    <p className="sz-nights-date mt-1 flex items-center gap-2.5 text-3xl font-bold leading-tight text-foreground">
                      <Swatch category={reading.category} />{CLASS_COPY[reading.category].name}
                    </p>
                    <p className="mt-1 text-sm text-foreground">{CLASS_COPY[reading.category].means}</p>
                    <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{ratioText(reading.ratio)} {sourceText(reading.source)}</p>
                  </>
                ) : (
                  <>
                    <p className="mt-1 font-display text-lg font-bold leading-snug text-foreground">{fillNightsCopy(nightsCopy.skyNational, { percent: Math.round(shares[0] + shares[1]), area: areaName })}</p>
                    <p className="mt-1 text-sm text-muted-foreground">{nightsCopy.skyPickHint}</p>
                  </>
                )}
              </div>
              {reading && (
                <p className="mt-2 text-sm text-muted-foreground">
                  {nightsCopy.skySafetyShort}{' '}
                  <a href="#nights-sky-safety" className="font-semibold text-primary underline underline-offset-4">{nightsCopy.skySafetyLink}</a>
                </p>
              )}
              <div className="mt-3 flex flex-wrap gap-2">
                <Button type="button" variant="outline" size="sm" className="min-h-11 sm:min-h-9" disabled={!planes || locating}
                  onClick={() => gpsAvailable() ? void locate() : notify.error(nightsCopy.skyLocateOutside)}>
                  <LocateFixed className="size-4" aria-hidden="true" />{locating ? nightsCopy.skyLocating : nightsCopy.skyLocate}
                </Button>
                {spot?.placeId !== undefined && (
                  <Button asChild variant="outline" size="sm" className="min-h-11 sm:min-h-9">
                    <Link href={`/mishwar/${spot.placeId}`}>
                      <ExternalLink className="size-3.5" aria-hidden="true" />{nightsCopy.skyPlaceOpen}
                    </Link>
                  </Button>
                )}
                {spot && (
                  <>
                    <Button type="button" variant="ghost" size="sm" className="min-h-11 sm:min-h-9"
                      onClick={() => void copyText(skyUrl(window.location.origin + '/atlas/nights', { gov, point: spot }))}>
                      <Copy className="size-3.5" aria-hidden="true" />{nightsCopy.copyLink}
                    </Button>
                    <Button type="button" variant="ghost" size="sm" className="min-h-11 sm:min-h-9" onClick={() => choose(undefined)}>
                      <X className="size-3.5" aria-hidden="true" />{nightsCopy.skyClear}
                    </Button>
                  </>
                )}
              </div>
            </section>
            <NightsMoon lat={spot?.lat ?? home.lat} lng={spot?.lng ?? home.lng} place={spot?.name ?? home.nameAr} />
            <section aria-labelledby="nights-sky-legend" className="border-t border-border pt-4">
              <h2 id="nights-sky-legend" className="font-semibold text-foreground">{nightsCopy.skyLegendTitle}</h2>
              <p className="text-xs text-muted-foreground">{fillNightsCopy(nightsCopy.skyLegendShare, { area: areaName })}</p>
              <ul className="mt-2.5 space-y-1.5 text-sm">
                {SKY_CLASSES.map((category, index) => (
                  <li key={category} className="flex items-center gap-2.5" aria-current={reading?.category === category || undefined}>
                    <Swatch category={category} />
                    <span className={`me-auto ${reading?.category === category ? 'font-semibold text-primary' : 'text-foreground'}`}>{CLASS_COPY[category].name}</span>
                    <bdi dir="ltr" className="tabular-nums text-muted-foreground">{formatNumber(shares[index], shares[index] < 1 ? 1 : 0)}%</bdi>
                  </li>
                ))}
              </ul>
            </section>
          </>
        )}
        below={(
          <section aria-labelledby="nights-sky-places" className="mt-10 min-w-0">
            <h2 id="nights-sky-places" className="font-display text-xl font-bold text-foreground">{nightsCopy.skyPlacesTitle}</h2>
            <p className="mt-1 text-sm text-muted-foreground">{nightsCopy.skyPlacesSource}</p>
            <Alert id="nights-sky-safety" variant="warning" role="note" className="mt-4 scroll-mt-24">
              <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
              <div className="min-w-0 space-y-1">
                <AlertTitle>{nightsCopy.skySafetyTitle}</AlertTitle>
                <AlertDescription>{nightsCopy.skySafety}</AlertDescription>
              </div>
            </Alert>
            {places && places.length > 0 ? (
              <>
                <ol className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {places.slice(0, limit).map((place) => (
                    <li key={place.id}>
                      <button type="button" aria-pressed={spot?.placeId === place.id}
                        className="flex min-h-14 w-full items-center gap-3 rounded-xl border border-border bg-card px-3.5 py-2.5 text-start transition-colors hover:border-primary/50 hover:bg-muted/40 aria-pressed:border-primary aria-pressed:bg-primary/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        onClick={() => {
                          showPlace(place.id);
                          // The map and its answer sit above the list.
                          document.getElementById('nights-stage')?.scrollIntoView({ block: 'start' });
                        }}>
                        <Swatch category={place.category} />
                        <span className="min-w-0">
                          <span className="block font-semibold text-foreground">{place.name}</span>
                          <span className="block text-xs text-muted-foreground">{CLASS_COPY[place.category].name} · {place.kind}</span>
                        </span>
                      </button>
                    </li>
                  ))}
                </ol>
                {places.length > limit && (
                  <Button type="button" variant="outline" className="mt-4 min-h-11 sm:min-h-9" onClick={() => setLimit((value) => value + PLACES_STEP * 2)}>
                    {fillNightsCopy(nightsCopy.skyPlacesMore, { count: formatNumber(places.length - limit, 0) })}
                  </Button>
                )}
              </>
            ) : (
              <div className="mt-4 flex flex-wrap items-center gap-3 text-sm text-muted-foreground">
                <p role="status">{placesFailed ? nightsCopy.skyPlacesError : places ? nightsCopy.skyPlacesEmpty : nightsCopy.skyPlacesLoading}</p>
                {placesFailed && <Button type="button" variant="outline" size="sm" onClick={() => setAttempt((value) => value + 1)}>{nightsCopy.retry}</Button>}
                {places && (
                  <Button asChild variant="outline" size="sm">
                    <Link href="/mishwar">{nightsCopy.skyPlacesAdd}</Link>
                  </Button>
                )}
              </div>
            )}
          </section>
        )} />
      <details id="nights-sky-method" className="group mt-8 scroll-mt-24 border-y border-border">
        <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 py-3 font-semibold text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-details-marker]:hidden">
          {nightsCopy.skyMethodTitle}
          <ChevronDown aria-hidden="true" className="size-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180" />
        </summary>
        <div className="max-w-prose space-y-2 pb-4 text-sm leading-relaxed text-muted-foreground">
          <p>{fillNightsCopy(nightsCopy.skyMethodInput, { from: ymName(NIGHTS_SKY.from), to: ymName(NIGHTS_SKY.to) })}</p>
          <p>
            {nightsCopy.skyMethodModel}{' '}
            <a href={`https://doi.org/${NIGHTS_SKY.model_doi}`} className="font-semibold text-primary underline underline-offset-4"><bdi dir="ltr">Duriscoe et al. 2018</bdi></a>.{' '}
            {nightsCopy.skyMethodSplit}
          </p>
          <p>{nightsCopy.skyMethodLimits}</p>
        </div>
      </details>
    </>
  );
}

function ymName(ym: string) {
  const [year, month] = ym.split('-').map(Number);
  return monthName({ year, month });
}
