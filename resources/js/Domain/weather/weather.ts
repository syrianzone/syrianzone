import { useEffect, useState } from 'react';
import { api as client, API_V1, type ApiEnvelope } from '@/Lib/api';
import raw from '../../../data/weather.json';
import { resolveWeatherPoint, type LocationPreference } from '../location/preference';

/**
 * `/api/v1/weather` for the user's location, and the one display vocabulary for it.
 *
 * Only the current conditions are typed here: Home and Roznama render
 * temperature, Arabic description and an icon at their own sizes. The board's
 * weather widget asks the endpoint by governorate slug (not by the user's
 * resolved point) and adds its own forecast strip, but words the conditions and
 * the forecast codes from this module so one condition cannot print two ways.
 */

export interface WeatherResponse {
  governorate: string;
  temp: number;
  description: string;
  icon: string;
  forecast: WeatherForecastDay[];
}

export interface WeatherForecastDay {
  date: string;
  min: number;
  max: number;
  code: number;
}

export interface WeatherCurrent {
  temp: number;
  description: string;
  /** OpenWeather icon code; `WeatherIcon` maps it. */
  icon: string;
}

/**
 * The weather vocabulary both upstreams speak, from `resources/data/weather.json`:
 * the WMO code table (code, the English wording PHP stores, the Arabic label for
 * the conditions line and the short one the forecast chips use) and the
 * OpenWeather wordings `/api/v1/weather` sends, which have no code. The same file
 * is read by `SyriaClimateService` and the environmental-data aggregator, so a
 * condition cannot be worded three ways.
 */
const WEATHER_DESCRIPTIONS_AR: Record<string, string> = Object.fromEntries([
  ...raw.codes.map((row) => [row.en, row.label] as const),
  ...raw.descriptions.map((row) => [row.en, row.label] as const),
].map(([en, label]) => [en.trim().toLowerCase(), label]));

/** WMO codes from the forecast upstream (the server passes the code through raw). */
const FORECAST_CODES_AR: Record<number, string> = Object.fromEntries(
  raw.codes.map((row) => [row.code, row.short] as const),
);

export function weatherDescriptionAr(description: string): string {
  return WEATHER_DESCRIPTIONS_AR[description.trim().toLowerCase()] ?? description;
}

/** A forecast day's WMO code in Arabic; null for a code the table does not know. */
export function weatherCodeAr(code: number): string | null {
  return FORECAST_CODES_AR[code] ?? null;
}

/**
 * A WMO weather code (Open-Meteo) as the OpenWeather icon code `WeatherIcon`
 * draws, so both upstreams share one set of icons. Null for an unknown code.
 */
export function wmoIconCode(code: number | null | undefined, isDay: boolean | null = true): string | null {
  if (code === null || code === undefined) return null;
  const suffix = isDay === false ? 'n' : 'd';
  const icon =
    code === 0 ? '01'
      : code === 1 ? '02'
        : code === 2 ? '03'
          : code === 3 ? '04'
            : code === 45 || code === 48 ? '50'
              : (code >= 51 && code <= 57) || (code >= 80 && code <= 82) ? '09'
                : code >= 61 && code <= 67 ? '10'
                  : (code >= 71 && code <= 77) || code === 85 || code === 86 ? '13'
                    : code >= 95 && code <= 99 ? '11'
                      : null;
  return icon === null ? null : `${icon}${suffix}`;
}

const WIND_FROM_AR = ['شمالية', 'شمالية شرقية', 'شرقية', 'جنوبية شرقية', 'جنوبية', 'جنوبية غربية', 'غربية', 'شمالية غربية'];

/**
 * The direction a wind blows from, in degrees, as Arabic names it («رياح
 * شمالية غربية»): the adjective for one of eight compass points.
 */
export function windFromAr(degrees: number | null | undefined): string | null {
  if (degrees === null || degrees === undefined || !Number.isFinite(degrees)) return null;
  return WIND_FROM_AR[Math.round((((degrees % 360) + 360) % 360) / 45) % 8];
}

export const WEATHER_URL = `${API_V1}/weather`;

/** Client-side cache window for the current conditions (sessionStorage, per point). */
const CACHE_TTL_MS = 15 * 60 * 1000;

export function weatherCacheKey(point: { lat: number; lon: number }): string {
  return `sz_weather_${point.lat}_${point.lon}`;
}

interface CachedWeather {
  data: WeatherResponse;
  timestamp: number;
}

function readCached(key: string): WeatherResponse | null {
  try {
    const raw = window.sessionStorage.getItem(key);
    if (!raw) return null;
    const cached = JSON.parse(raw) as CachedWeather;
    return Date.now() - cached.timestamp < CACHE_TTL_MS ? cached.data : null;
  } catch {
    return null;
  }
}

function writeCached(key: string, data: WeatherResponse): void {
  try {
    window.sessionStorage.setItem(key, JSON.stringify({ data, timestamp: Date.now() }));
  } catch {
    // private mode / quota: the next mount simply fetches again
  }
}

export async function fetchWeather(point: { lat: number; lon: number }): Promise<WeatherResponse> {
  return (await client.get<ApiEnvelope<WeatherResponse>>(WEATHER_URL, { params: { lat: point.lat, lon: point.lon } })).data;
}

/**
 * The board's read: the same endpoint keyed by governorate slug instead of the
 * user's resolved point, so its weather tile is not tied to the page's location.
 * The widget's react-query supplies the caching.
 */
export async function fetchWeatherByGovernorate(governorate: string): Promise<WeatherResponse> {
  return (await client.get<ApiEnvelope<WeatherResponse>>(WEATHER_URL, { params: { governorate } })).data;
}

export interface UseWeatherOptions {
  enabled?: boolean;
  /** Reuse Home's 15-minute `sessionStorage` entry (Roznama never cached). */
  sessionCache?: boolean;
}

/**
 * Current conditions for the user's location. A plain effect because both
 * callers (Home, Roznama) are plain-effect surfaces.
 */
export function useWeather(
  location: LocationPreference,
  options: UseWeatherOptions = {},
): { weather: WeatherCurrent | null; loading: boolean } {
  const { enabled = true, sessionCache = false } = options;
  const [weather, setWeather] = useState<WeatherCurrent | null>(null);
  const [loading, setLoading] = useState(enabled);

  const point = resolveWeatherPoint(location);
  const key = `${point.lat},${point.lon}`;

  useEffect(() => {
    if (!enabled) {
      setLoading(false);
      return;
    }
    let superseded = false;
    const publish = (data: WeatherResponse) => {
      setWeather({
        temp: Math.round(data.temp),
        description: weatherDescriptionAr(data.description),
        icon: data.icon,
      });
    };

    const cacheKey = weatherCacheKey(point);
    if (sessionCache) {
      const cached = readCached(cacheKey);
      if (cached) {
        publish(cached);
        setLoading(false);
        return;
      }
    }

    setLoading(true);
    fetchWeather(point)
      .then((data) => {
        if (superseded) return;
        if (sessionCache) writeCached(cacheKey, data);
        publish(data);
      })
      .catch(() => {
        if (superseded) return;
        // Weather is secondary on every surface that shows it: the page renders
        // without the strip, so a failure is not worth a toast.
        setWeather(null);
      })
      .finally(() => {
        if (!superseded) setLoading(false);
      });

    return () => {
      superseded = true;
    };
  }, [key, enabled, sessionCache]);

  return { weather, loading };
}
