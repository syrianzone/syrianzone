import { describe, expect, it } from 'vitest';
import { shortcutsFor } from './directory';

const services = ['maps', 'currency', 'muslim', 'roznama', 'transit', 'jobs', 'mishwar'].map(id => ({
    id, text: id, href: '/' + id,
}));

describe('home shortcuts', () => {
    it('limits the default list to six available destinations', () => {
        expect(shortcutsFor(services, null).map(s => s.id)).toEqual([
            'roznama', 'muslim', 'currency', 'transit', 'jobs', 'mishwar',
        ]);
    });

    it('respects the selected order, skips removed services and never invents links', () => {
        expect(shortcutsFor(services, ['maps', 'missing', 'jobs', 'maps'])).toEqual([services[0], services[5]]);
        expect(shortcutsFor(services, [])).toEqual([]);
    });
});
