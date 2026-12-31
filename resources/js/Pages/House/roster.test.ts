import { describe, expect, it } from 'vitest';
import { buildRoster, isSitting, placeOf, standing } from './roster';

const [row] = buildRoster(undefined);

describe('the roster', () => {
    it('takes the governorate an admin chose before the text the source wrote', () => {
        const [member] = buildRoster([{ ...row, governorate_ar: 'ادلب', governorate_id: 'hama', district: '' }]);
        expect(member.governorate_ar).toBe('حماة');
        expect(placeOf(member)).toBe('حماة');
    });

    it('reads the source\'s spelling when no governorate was chosen', () => {
        expect(buildRoster([{ ...row, governorate_ar: 'ادلب', governorate_id: null }])[0].governorate_ar).toBe('إدلب');
    });

    it('says how a sitting member came to the seat and why a former one left it', () => {
        expect(standing({ ...row, status: '', selection_method: 'تعيين' })).toBe('تعيين');
        expect(isSitting({ ...row, status: '' })).toBe(true);
        expect(standing({ ...row, status: 'resigned', selection_method: 'تعيين' })).toBe('مستقيل');
    });
});
