import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { govWebFlagLabel } from './constants';

const scanner = readFileSync('scripts/gov_web_scanner.py', 'utf8');
const patterns = scanner.slice(scanner.indexOf('SOFT_404_PATTERNS'), scanner.indexOf('CONTACT_PATTERNS'));
const flags = [
    ...[...patterns.matchAll(/^ {4}\("(\w+)"/gm)].map((m) => m[1]),
    ...[...scanner.matchAll(/soft_404_flags(?:\.append\(|": \[)"(\w+)"/g)].map((m) => m[1]),
    ...[...scanner.matchAll(/error_kind = "(\w+)"/g)].map((m) => m[1]),
    'http_404',
    'http_410',
    'cross_host_redirect:example.com',
];

describe('govWebFlagLabel', () => {
    it('has Arabic for every flag the scanner can write', () => {
        expect(flags).toEqual(expect.arrayContaining(['coming_soon', 'dns_nxdomain', 'thin_or_empty_body', 'timeout']));
        expect(flags.filter((flag) => !/[\u0600-\u06FF]/.test(govWebFlagLabel(flag)))).toEqual([]);
    });

    it('keeps the target of a redirect, and a flag it does not know', () => {
        expect(govWebFlagLabel('cross_host_redirect:example.com')).toBe('تحويل إلى نطاق آخر: example.com');
        expect(govWebFlagLabel('cross_host_redirect:2606:4700::1111')).toBe('تحويل إلى نطاق آخر: 2606:4700::1111');
        expect(govWebFlagLabel('new_flag')).toBe('new_flag');
    });
});
