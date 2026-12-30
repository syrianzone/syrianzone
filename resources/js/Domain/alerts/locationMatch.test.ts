import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import type { LocationPreference } from '@/Domain/location/preference';
import { alertMatchesUserLocation, partitionHomeAlerts } from './locationMatch';
import type { ActiveBannerAlert } from './types';
import type { AlertBoundaries } from './locationBoundaries';
import { parseOfficialLines } from './vocabulary';
import { ageAlert } from './alertLifecycle';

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

  it('ages a regional gap as upcoming and displays the current ticker region with its own metadata', () => {
    const now = Date.parse('2026-12-30T10:00:00Z');
    const early = {
      ...makeAlert(),
      headline: 'Damascus warning',
      severity: 'Extreme',
      onset_at: '2026-12-30T06:00:00Z',
      expires_at: '2026-12-30T09:00:00Z',
    };
    const late = {
      ...makeAlert(),
      headline: 'Aleppo warning',
      severity: 'Minor',
      governorates: ['aleppo'],
      effective_at: '2026-12-30T12:00:00Z',
      expires_at: '2026-12-30T18:00:00Z',
    };
    const parent = {
      ...early, slug: 'regional-parent', expires_at: late.expires_at, zones: [early, late].map((zone) => ({
        headline: zone.headline,
        severity: zone.severity,
        governorates: zone.governorates,
        area_summary: zone.area_summary,
        is_nationwide: zone.is_nationwide,
        bbox: zone.bbox,
        effective_at: zone.effective_at,
        onset_at: zone.onset_at,
        expires_at: zone.expires_at,
        instruction_excerpt: zone.instruction_excerpt,
      })),
    };
    expect(ageAlert(parent, now, parent.zones)).toMatchObject({ lifecycle_status: 'upcoming', severity: 'Minor' });
    expect(ageAlert(parent, Date.parse(late.effective_at), parent.zones).lifecycle_status).toBe('active');

    const clock = vi.spyOn(Date, 'now').mockReturnValue(now);
    try {
      const { ticker, urgentTop } = partitionHomeAlerts([parent], damascusCity);
      expect(urgentTop).toHaveLength(0);
      expect(ticker).toMatchObject([{
        slug: 'regional-parent', headline: late.headline, severity: late.severity,
        governorates: late.governorates, lifecycle_status: 'upcoming', effective_at: late.effective_at,
      }]);
    } finally {
      clock.mockRestore();
    }
  });
});
