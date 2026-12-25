import { describe, expect, it } from 'vitest';
import { buildRoster, governorateIdOf, isSitting } from './roster';
import { postOf } from './sharePicture';

const members = buildRoster(undefined).filter(isSitting);
const from = (id: string) => members.filter((member) => governorateIdOf(member.governorate_ar) === id);

describe('the words that go with a picture', () => {
    it('say how many were elected and how many appointed', () => {
        expect(postOf({ governorate: 'aleppo', name: 'حلب' }, from('aleppo'))).toEqual({
            title: 'أعضاء مجلس الشعب عن محافظة حلب',
            text: 'أعضاء مجلس الشعب عن محافظة حلب: 47 عضواً، 32 بالانتخابات و15 بالتعيين.\n\nكم واحداً منهم تعرف؟',
            link: 'https://syrian.zone/house?governorate=aleppo',
        });
        expect(postOf({ governorate: 'sweida', name: 'السويداء' }, from('sweida')).text).toContain('عضوان، 2 بالتعيين.');
    });

    it('do not ask how many of one member the reader knows', () => {
        const { text } = postOf({ governorate: 'sweida', name: 'السويداء' }, from('sweida').slice(0, 1));
        expect(text).toBe('أعضاء مجلس الشعب عن محافظة السويداء: عضو واحد، بالتعيين.\n\nهل تعرف من يمثلها؟');
    });

    it('say where the reader stands, and lead to the generations', () => {
        const { text, link } = postOf({ year: 1986 }, members);
        expect(text).toBe('أنا من مواليد 1986: أصغر من 175 عضواً وأكبر من 20 عضواً في مجلس الشعب.\n\nوأنت، من أي جيل؟');
        expect(link).toBe('https://syrian.zone/house?view=ages');
    });
});
