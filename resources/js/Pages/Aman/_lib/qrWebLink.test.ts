import { describe, expect, it } from 'vitest';
import { qrWebLink } from './qrWebLink';

describe('QR web addresses', () => {
    it.each([
        'https://www.gabc.gov.sy/',
        'http://example.org',
        'bnr.cb.gov.sy/Exchange?ref=Qr#start',
        'https://مثال.سورية',
    ])('retains the exact value of %s', (address) => {
        expect(qrWebLink(` ${address}\n`)).toBe(address);
    });

    it.each([
        '',
        'WIFI:T:WPA;S:office.example;P:private-passphrase;;',
        'mailto:example@example.org',
        'tel:+963123456789',
        'bitcoin:example.org',
        'javascript:alert(1)',
        'https://gov.sy@elsewhere.example',
        'https://www.gabc.gov.sy\\@somewhere.example',
        'https://www.gabc.gov.sy/ خطأ',
        'Some text about example.org',
        '//example.org',
        '127.0.0.1:8000',
    ])('keeps non-web or unsafe payload %s out of the lookup', (payload) => {
        expect(qrWebLink(payload)).toBeNull();
    });
});
