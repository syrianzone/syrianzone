import { describe, expect, it } from 'vitest';
import type { LocationPreference } from '@/Domain/location/preference';
import { alertMatchesUserLocation, partitionHomeAlerts } from './locationMatch';
import type { ActiveBannerAlert } from './types';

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

  it('matches GPS/IP coordinates against alert bbox and avoids elevating for diaspora coordinates', () => {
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

    expect(alertMatchesUserLocation(latakiaAlert, gpsInLatakia)).toBe(true);
    expect(alertMatchesUserLocation(latakiaAlert, ipInBerlin)).toBe(false);
  });
});
