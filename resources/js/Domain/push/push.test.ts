import { describe, expect, it } from 'vitest';
import { parseChoice } from './push';

const stored = { topics: ['jobs', 'prayer'], governorate: 'homs', endpoint: 'https://push.test/1', publicKey: 'key' };

describe('parseChoice', () => {
    it('reads what savePushChoice stored', () => {
        expect(parseChoice(JSON.stringify(stored))).toEqual({ ...stored, topics: ['prayer', 'jobs'] });
    });

    it('drops a topic the site no longer has, which the server would refuse', () => {
        expect(parseChoice(JSON.stringify({ ...stored, topics: ['jobs', 'retired'] }))?.topics).toEqual(['jobs']);
    });

    it.each([null, 'not json', '{}', '[]', '{"topics":"jobs"}'])('reads %s as no choice', (raw) => {
        expect(parseChoice(raw)).toBeNull();
    });
});
