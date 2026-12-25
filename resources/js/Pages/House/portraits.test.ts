import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import portraits from '../../../data/house-portraits.json';
import { portraitUrl, unpack } from './portraits';
import { buildRoster } from './roster';

const members = buildRoster(undefined);
const listed = members.filter((member) => member.member_number in portraits);

describe('the members\' photos', () => {
    it('stand on this member only: a number that went to someone else has none', () => {
        listed.slice(0, 1).forEach((member) => {
            expect(portraitUrl(member, 'large')).toBe(`/images/house/${member.member_number}.webp`);
            expect(portraitUrl(member, 'small')).toBe(`/images/house/${member.member_number}-s.webp`);
            expect(portraitUrl({ ...member, name_ar: 'عضو آخر' }, 'large')).toBeNull();
        });
        expect(portraitUrl({ member_number: 'new', name_ar: 'عضو جديد' }, 'large')).toBeNull();
    });

    it('all belong to a member of that name, and every file is there', () => {
        expect(Object.keys(portraits)).toHaveLength(listed.length);
        const missing = listed.flatMap((member) => (['large', 'small'] as const).map((size) => ({ number: member.member_number, url: portraitUrl(member, size) })))
            .filter(({ url }) => !url || !existsSync(`public${url}`));
        expect(missing).toEqual([]);
    });

    it('come in one file, in the order of the list (npm run faces:house)', async () => {
        const pack = readFileSync('resources/data/house-faces.bin');
        const photos = unpack(new Uint8Array(pack).buffer);
        const numbers = Object.keys(portraits);
        expect(photos).toHaveLength(numbers.length);
        const wrong = [];
        for (const [i, number] of numbers.entries()) {
            if (!readFileSync(`public/images/house/${number}-s.webp`).equals(Buffer.from(await photos[i].arrayBuffer()))) wrong.push(number);
        }
        expect(wrong).toEqual([]);
    });
});
