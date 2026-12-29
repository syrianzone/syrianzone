import { describe, expect, it } from 'vitest';
import { hasPunycodeLabel, resolveVerdict } from './LinkResult';
import type { AmanLinkResult } from '@/Domain/aman/links';

describe('LinkResult helpers', () => {
    it('always prioritizes a published warning over positive directory and .gov.sy matches', () => {
        const conflicting: AmanLinkResult = {
            host: 'www.gabc.gov.sy',
            government_namespace: true,
            matches: [
                {
                    source: 'syrian_zone',
                    name: 'المساحة السورية',
                    href: '/',
                    kind: 'website',
                    match: 'exact',
                },
                {
                    source: 'crossings',
                    name: 'الهيئة العامة للمنافذ البرية والبحرية',
                    href: '/crossings',
                    kind: 'government',
                    match: 'exact',
                },
            ],
            warning: {
                scope: 'url',
                category: 'phishing',
                note: 'تم الإبلاغ عن اختراق هذه الصفحة مؤقتاً.',
                reviewed_at: '2026-12-29',
            },
        };

        const verdict = resolveVerdict(conflicting);
        expect(verdict.tone).toBe('destructive');
        expect(verdict.title).toContain('تصيّد');

        const suspiciousVerdict = resolveVerdict({
            ...conflicting,
            warning: { ...conflicting.warning!, category: 'suspicious' },
        });
        expect(suspiciousVerdict.tone).toBe('warning');
    });

    it('detects punycode labels on IDN and homograph hosts', () => {
        expect(hasPunycodeLabel('xn--syrin-2sa.zone')).toBe(true);
        expect(hasPunycodeLabel('gabc.xn--gv-4kc.sy')).toBe(true);
        expect(hasPunycodeLabel('XN--OGBPF8FL')).toBe(true);
        expect(hasPunycodeLabel('syrian.zone')).toBe(false);
        expect(hasPunycodeLabel('www.gabc.gov.sy')).toBe(false);
    });
});
