import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { LocationPreference } from '@/Domain/location/preference';
import { alertMatchesUserLocation, partitionHomeAlerts } from './locationMatch';
import type { ActiveBannerAlert } from './types';
import type { AlertBoundaries } from './locationBoundaries';
import { parseOfficialLines } from './vocabulary';

const boundaries: AlertBoundaries = {
  country: JSON.parse(readFileSync('public/assets/population/syria_border.geojson', 'utf8')),
  provinces: JSON.parse(readFileSync('public/assets/population/syria_provinces_opt.geojson', 'utf8')),
};

function makeAlert(overrides: Partial<ActiveBannerAlert> = {}): ActiveBannerAlert {
  return {
    slug: '2026-12-30-a1b2c3d4',
    identifier: 'urn:oid:1',
    headline: 'تحذير تجريبي',
    event: 'حدث',
    category: 'Met',
    severity: 'Moderate',
    urgency: 'Expected',
    certainty: 'Likely',
    msg_type: 'Alert',
    lifecycle_status: 'active',
    sender_name: 'وزارة الطوارئ وإدارة الكوارث',
    area_summary: 'دمشق',
    governorates: ['damascus'],
    is_nationwide: false,
    bbox: [36.2, 33.4, 36.4, 33.6],
    sent_at: '2026-12-30T00:00:00+00:00',
    effective_at: null,
    onset_at: null,
    expires_at: '2026-12-31T00:00:00+00:00',
    instruction_excerpt: null,
    ...overrides,
  };
}

const damascusCity: LocationPreference = {
  city: 'damascus',
  useCustomCoords: false,
  customLat: '',
  customLon: '',
  mode: 'city',
  geo: null,
};

describe('alerts homepage location matching & two-tier partitioning', () => {
  it('elevates ONLY Extreme alerts affecting the user governorate to urgentTop and prioritizes ticker by severity then location', () => {
    const redDamascus = makeAlert({ slug: 'red-dam', severity: 'Extreme', governorates: ['damascus'] });
    const redAleppo = makeAlert({ slug: 'red-alp', severity: 'Extreme', governorates: ['aleppo'], bbox: [37.0, 36.1, 37.3, 36.3] });
    const severeDamascus = makeAlert({ slug: 'sev-dam', severity: 'Severe', governorates: ['damascus'] });
    const modDamascus = makeAlert({ slug: 'mod-dam', severity: 'Moderate', governorates: ['damascus'] });
    const modNationwide = makeAlert({ slug: 'mod-all', severity: 'Moderate', governorates: [], is_nationwide: true });
    const modLatakia = makeAlert({ slug: 'mod-lat', severity: 'Moderate', governorates: ['latakia'], bbox: [35.7, 35.4, 35.9, 35.6] });

    const { urgentTop, ticker } = partitionHomeAlerts(
      [modLatakia, modNationwide, modDamascus, redAleppo, severeDamascus, redDamascus],
      damascusCity,
    );

    expect(urgentTop.map((a) => a.slug)).toEqual(['red-dam']);
    // Highest severity first, then specific local match > nationwide > non-local
    expect(ticker.map((a) => a.slug)).toEqual(['red-alp', 'sev-dam', 'mod-dam', 'mod-all', 'mod-lat']);
  });

  it('matches GPS/IP coordinates using the country and governorate boundaries', () => {
    const latakiaAlert = makeAlert({
      severity: 'Extreme',
      governorates: ['latakia'],
      bbox: [35.6, 35.3, 36.1, 35.8],
    });

    const gpsInLatakia: LocationPreference = {
      ...damascusCity,
      mode: 'gps',
      geo: { lat: 35.53, lon: 35.79, label: 'اللاذقية', source: 'gps', at: Date.now() },
    };

    const ipInBerlin: LocationPreference = {
      ...damascusCity,
      mode: 'ip',
      geo: { lat: 52.52, lon: 13.4, label: 'Berlin', source: 'ip', at: Date.now() },
    };

    expect(alertMatchesUserLocation(latakiaAlert, gpsInLatakia, boundaries)).toBe(true);
    expect(alertMatchesUserLocation(latakiaAlert, ipInBerlin, boundaries)).toBe(false);
  });

  it('distinguishes Damascus from its countryside and checks national warnings near the border', () => {
    const gps = (lat: number, lon: number): LocationPreference => ({
      ...damascusCity, mode: 'gps', geo: { lat, lon, label: '', source: 'gps', at: Date.now() },
    });
    const rural = makeAlert({ governorates: ['rural-damascus'], bbox: null });
    const nationwide = makeAlert({ is_nationwide: true, bbox: null });
    expect(alertMatchesUserLocation(rural, gps(33.51, 36.29), boundaries)).toBe(false);
    expect(alertMatchesUserLocation(rural, gps(33.72, 36.10), boundaries)).toBe(true);
    expect(alertMatchesUserLocation(nationwide, gps(34.46, 40.91), boundaries)).toBe(true);
    expect(alertMatchesUserLocation(nationwide, gps(34, 35.90), boundaries)).toBe(false);
  });

  it('strips list markers while retaining negative values in official instructions', () => {
    expect(parseOfficialLines('-5 درجات\n- ابتعد عن مجرى النهر')).toEqual(['-5 درجات', 'ابتعد عن مجرى النهر']);
  });
});
