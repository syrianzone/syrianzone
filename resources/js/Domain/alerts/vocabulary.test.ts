import { describe, expect, it } from 'vitest';
import {
  categoryLabel,
  isCurrentLifecycle,
  lifecycleMeta,
  parseOfficialLines,
  safeExternalUrl,
  severityMeta,
} from './vocabulary';

describe('alerts vocabulary', () => {
  it('maps CAP severities to ranked metadata and falls back to Unknown', () => {
    expect(severityMeta('Extreme').rank).toBeGreaterThan(severityMeta('Severe').rank);
    expect(severityMeta('Severe').rank).toBeGreaterThan(severityMeta('Moderate').rank);
    expect(severityMeta('Moderate').rank).toBeGreaterThan(severityMeta('Minor').rank);
    expect(severityMeta('SomethingElse').key).toBe('Unknown');
  });

  it('distinguishes current (active/upcoming) from archived lifecycle states', () => {
    expect(isCurrentLifecycle('active')).toBe(true);
    expect(isCurrentLifecycle('upcoming')).toBe(true);
    expect(isCurrentLifecycle('expired')).toBe(false);
    expect(isCurrentLifecycle('cancelled')).toBe(false);
    expect(isCurrentLifecycle('superseded')).toBe(false);
    expect(lifecycleMeta('active').label).toBe('سارٍ الآن');
  });

  it('translates CAP hazard categories into Arabic', () => {
    expect(categoryLabel('Met')).toBe('أحوال جوية وبحرية');
    expect(categoryLabel('CBRNE')).toBe('مخلفات حرب ومواد خطرة');
    expect(categoryLabel('UnknownCategory')).toBe('تنبيهات أخرى');
  });

  it('cleans ClimWeb decorative bullet prefixes into scannable lines', () => {
    const raw = "🔹 الابتعاد عن مجرى النهر.\r\n▪️ عدم السباحة.\n- الالتزام بالتعليمات.\n\n";
    expect(parseOfficialLines(raw)).toEqual([
      'الابتعاد عن مجرى النهر.',
      'عدم السباحة.',
      'الالتزام بالتعليمات.',
    ]);
  });

  it('allows only http(s) URLs in safeExternalUrl', () => {
    expect(safeExternalUrl('https://climweb.med.gov.sy/alert')).toBe('https://climweb.med.gov.sy/alert');
    expect(safeExternalUrl('javascript:alert(1)')).toBeNull();
    expect(safeExternalUrl('data:text/html,hi')).toBeNull();
    expect(safeExternalUrl(null)).toBeNull();
  });
});
