import { describe, expect, it } from 'vitest';
import { alertShareSnapshot } from './shareSnapshot';
import type { EmergencyAlertDetail } from './types';

function makeDetail(overrides: Partial<EmergencyAlertDetail> = {}): EmergencyAlertDetail {
  return {
    slug: '2026-12-30-a1b2c3d4',
    identifier: 'urn:oid:1',
    chain_key: 'urn:oid:1',
    is_latest_in_chain: true,
    version_count: 1,
    msg_type: 'Alert',
    lifecycle_status: 'active',
    category: 'Met',
    categories: ['Met'],
    event: 'عاصفة',
    event_code: null,
    severity: 'Severe',
    urgency: 'Expected',
    certainty: 'Likely',
    headline: 'عاصفة على الساحل',
    description: null,
    instruction: null,
    audience: null,
    sender: 'mhews@med.gov.sy',
    sender_name: 'وزارة الطوارئ وإدارة الكوارث',
    contact: null,
    response_types: [],
    areas: [],
    area_summary: 'اللاذقية، دمشق',
    governorates: ['latakia', 'damascus'],
    is_nationwide: false,
    centroid_lat: 34.5,
    centroid_lng: 36.1,
    bbox: [35.5, 33.4, 36.5, 35.8],
    geojson: {
      type: 'FeatureCollection',
      features: [
        {
          type: 'Feature',
          properties: { info_index: 0, severity: 'Severe' },
          geometry: { type: 'Polygon', coordinates: [[[35.7, 35.4], [35.9, 35.4], [35.9, 35.6], [35.7, 35.4]]] },
        },
        {
          type: 'Feature',
          properties: { info_index: 1, severity: 'Moderate' },
          geometry: { type: 'Polygon', coordinates: [[[36.2, 33.4], [36.4, 33.4], [36.4, 33.6], [36.2, 33.4]]] },
        },
      ],
    },
    source_web_url: null,
    source_xml_url: null,
    sent_at: '2026-12-30T05:00:00Z',
    effective_at: null,
    onset_at: '2026-12-30T06:00:00Z',
    expires_at: '2026-12-30T12:00:00Z',
    validity_windows: [
      { effective_at: '2026-12-30T06:00:00Z', onset_at: '2026-12-30T06:00:00Z', expires_at: '2026-12-30T09:00:00Z', severity: 'Severe' },
      { effective_at: '2026-12-30T06:00:00Z', onset_at: '2026-12-30T06:00:00Z', expires_at: '2026-12-30T12:00:00Z', severity: 'Moderate' },
    ],
    info_blocks: [
      {
        headline: 'عاصفة على الساحل',
        event: 'عاصفة',
        severity: 'Severe',
        urgency: 'Expected',
        certainty: 'Likely',
        description: null,
        instruction: null,
        audience: null,
        area_summary: 'اللاذقية',
        governorates: ['latakia'],
        is_nationwide: false,
        effective_at: '2026-12-30T06:00:00Z',
        onset_at: '2026-12-30T06:00:00Z',
        expires_at: '2026-12-30T09:00:00Z',
      },
      {
        headline: 'موجة حر في دمشق',
        event: 'موجة حر',
        severity: 'Moderate',
        urgency: 'Expected',
        certainty: 'Likely',
        description: null,
        instruction: null,
        audience: null,
        area_summary: 'دمشق',
        governorates: ['damascus'],
        is_nationwide: false,
        effective_at: '2026-12-30T06:00:00Z',
        onset_at: '2026-12-30T06:00:00Z',
        expires_at: '2026-12-30T12:00:00Z',
      },
    ],
    latest_version_slug: null,
    cancelled_by_slug: null,
    ...overrides,
  };
}

describe('alertShareSnapshot', () => {
  it('replaces an ended first region headline with the remaining region headline', () => {
    const snapshot = alertShareSnapshot(makeDetail(), Date.parse('2026-12-30T10:00:00Z'));

    expect(snapshot.headline).toBe('موجة حر في دمشق');
    expect(snapshot.severity).toBe('Moderate');
    expect(snapshot.area_summary).toBe('دمشق');
    expect(snapshot.governorates).toEqual(['damascus']);
    expect(snapshot.geojson?.features).toHaveLength(1);
    expect(snapshot.geojson?.features[0].properties?.info_index).toBe(1);
  });

  it('prefers active remaining regions over upcoming regions, then highest severity', () => {
    const alert = makeDetail({
      expires_at: '2026-12-30T18:00:00Z',
      validity_windows: [
        { effective_at: '2026-12-30T06:00:00Z', onset_at: null, expires_at: '2026-12-30T09:00:00Z', severity: 'Extreme' },
        { effective_at: '2026-12-30T13:00:00Z', onset_at: null, expires_at: '2026-12-30T18:00:00Z', severity: 'Extreme' },
        { effective_at: '2026-12-30T08:00:00Z', onset_at: null, expires_at: '2026-12-30T12:00:00Z', severity: 'Minor' },
        { effective_at: '2026-12-30T08:00:00Z', onset_at: null, expires_at: '2026-12-30T12:00:00Z', severity: 'Severe' },
      ],
      info_blocks: [
        { ...makeDetail().info_blocks[0], headline: 'تحذير منتهٍ', severity: 'Extreme', expires_at: '2026-12-30T09:00:00Z' },
        { ...makeDetail().info_blocks[1], headline: 'تحذير قادم بالغ الخطورة', severity: 'Extreme', effective_at: '2026-12-30T13:00:00Z', expires_at: '2026-12-30T18:00:00Z' },
        { ...makeDetail().info_blocks[1], headline: 'تنبيه سارٍ طفيف', severity: 'Minor', effective_at: '2026-12-30T08:00:00Z', expires_at: '2026-12-30T12:00:00Z' },
        { ...makeDetail().info_blocks[1], headline: 'تحذير سارٍ شديد', severity: 'Severe', effective_at: '2026-12-30T08:00:00Z', expires_at: '2026-12-30T12:00:00Z' },
      ],
    });

    const snapshot = alertShareSnapshot(alert, Date.parse('2026-12-30T10:00:00Z'));
    expect(snapshot.headline).toBe('تحذير سارٍ شديد');
    expect(snapshot.severity).toBe('Severe');
  });

  it('selects the highest-severity active headline even when no region has ended', () => {
    const alert = makeDetail({
      headline: 'تنبيه ضباب خفيف',
      severity: 'Extreme',
      validity_windows: [
        { effective_at: '2026-12-30T06:00:00Z', onset_at: null, expires_at: '2026-12-30T14:00:00Z', severity: 'Minor' },
        { effective_at: '2026-12-30T06:00:00Z', onset_at: null, expires_at: '2026-12-30T14:00:00Z', severity: 'Extreme' },
      ],
      info_blocks: [
        { ...makeDetail().info_blocks[0], headline: 'تنبيه ضباب خفيف', severity: 'Minor', expires_at: '2026-12-30T14:00:00Z' },
        { ...makeDetail().info_blocks[1], headline: 'تحذير فيضان بالغ الخطورة', severity: 'Extreme', expires_at: '2026-12-30T14:00:00Z' },
      ],
    });

    const snapshot = alertShareSnapshot(alert, Date.parse('2026-12-30T08:00:00Z'));
    expect(snapshot.headline).toBe('تحذير فيضان بالغ الخطورة');
    expect(snapshot.severity).toBe('Extreme');
    expect(snapshot.geojson?.features).toHaveLength(2);
    expect(snapshot.centroid_lat).toBe(34.5);
  });

  it('keeps the original headline for historical snapshots and unaligned info blocks', () => {
    const expired = alertShareSnapshot(makeDetail(), Date.parse('2026-12-30T14:00:00Z'));
    expect(expired.lifecycle_status).toBe('expired');
    expect(expired.headline).toBe('عاصفة على الساحل');

    const unaligned = alertShareSnapshot(makeDetail({ info_blocks: [] }), Date.parse('2026-12-30T10:00:00Z'));
    expect(unaligned.headline).toBe('عاصفة على الساحل');
    expect(unaligned.geojson?.features).toHaveLength(1);
  });
});
