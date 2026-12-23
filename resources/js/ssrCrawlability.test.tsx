import React from 'react';
import { renderToString } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import type { PromiseCardData, PromiseStats } from '@/Domain/promises/types';
import type { Member2026 } from '@/Pages/House/members2026';
import type { PhonebookEntry } from '@/Domain/phonebook/types';
import type { OfficialEntity } from '@/Domain/syofficial/types';

vi.mock('@inertiajs/react', () => ({
    Link: ({ href, children, ...rest }: React.AnchorHTMLAttributes<HTMLAnchorElement> & { href: string }) => (
        <a href={href} {...rest}>{children}</a>
    ),
    usePage: () => ({
        url: '/',
        component: '',
        props: {
            auth: { user: null },
            effective_permissions: [],
            permissions: [],
        },
    }),
    useRemember: <T,>(initial: T) => React.useState<T>(initial),
    router: {
        replace: vi.fn(),
        remember: vi.fn(),
        get: vi.fn(),
    },
    Head: () => null,
}));

vi.mock('@/Layouts/MainLayout', () => ({
    default: ({ children }: { children: React.ReactNode }) => <main>{children}</main>,
}));

vi.mock('@/Lib/useCan', () => ({
    useCan: () => () => false,
    useCanAny: () => () => false,
    useCanModule: () => () => false,
}));

import PromisesIndex from '@/Pages/Promises/Index';
import MemberTable2026 from '@/Pages/House/MemberTable2026';
import PhonebookIndex from '@/Pages/Phonebook/Index';
import SyOfficialIndex from '@/Pages/SyOfficial/Index';

function makePromises(count: number): PromiseCardData[] {
    return Array.from({ length: count }, (_, idx) => {
        const num = idx + 1;
        return {
            id: `promise-uuid-${num}`,
            number: num,
            title: `وعد حكومي رقم ${num}`,
            speaker: { id: `spk-${num}`, name: `مسؤول ${num}`, title: 'وزير', image: null },
            institution: { id: 'inst-1', name: 'وزارة الطاقة' },
            sector: { id: 'sec-1', label: 'الطاقة', icon: null },
            isNational: true,
            governorates: [],
            tags: [],
            statementDate: '2025-01-10',
            deadlineDate: '2026-12-31',
            deadlineWording: null,
            status: 'in_progress',
            state: 'in_progress',
            daysLeft: 30,
            daysSince: 60,
            counter: { mode: 'left', value: 30 },
            keptLate: false,
            resolvedAt: null,
            target: null,
            votingOpen: true,
        };
    });
}

const EMPTY_PROMISE_STATS: PromiseStats = {
    total: 45,
    fulfilled: 5,
    keptLate: 0,
    partiallyFulfilled: 5,
    broken: 0,
    overdue: 5,
    open: 30,
    postponed: 0,
    retracted: 0,
};

function makeMembers(count: number): Member2026[] {
    return Array.from({ length: count }, (_, idx) => {
        const num = idx + 1;
        return {
            name_ar: `العضو رقم ${num}`,
            governorate_ar: 'دمشق',
            district: 'دمشق',
            town: '',
            gender: 'M',
            birth_year: '1980',
            age: '46',
            selection_method: 'انتخابات',
            category: 'كفاءة',
            status: 'active',
            member_number: String(num),
            management_position: '',
            facebook_url: '',
            twitter_url: '',
        };
    });
}

function makePhonebookEntries(count: number): PhonebookEntry[] {
    return Array.from({ length: count }, (_, idx) => {
        const num = idx + 1;
        return {
            id: `pb-${num}`,
            category_id: 'emergency',
            category_ar: 'طوارئ دمشق',
            category_en: 'Emergency',
            name_ar: `جهة خدمية رقم ${num}`,
            name_en: `Service Entity ${num}`,
            number: `011-900${String(num).padStart(4, '0')}`,
            is_whatsapp: true,
            source_url: null,
        };
    });
}

function makeOfficialEntities(count: number): OfficialEntity[] {
    return Array.from({ length: count }, (_, idx) => {
        const num = idx + 1;
        const socials: Record<string, string> = num % 2 === 0
            ? { website: `https://entity${num}.gov.sy` }
            : { twitter: `https://x.com/entity${num}` };
        return {
            id: `off-${num}`,
            name: `Official Entity ${num}`,
            name_ar: `الجهة الرسمية رقم ${num}`,
            description: `Description ${num}`,
            description_ar: `وصف الجهة رقم ${num}`,
            image: null,
            category: 'ministries',
            socials,
        };
    });
}

describe('SSR crawlability for progressive directory hubs', () => {
    it('renders all /promises links (#1 and #40+) in SSR HTML despite useProgressiveList', () => {
        const promises = makePromises(45);
        const html = renderToString(
            <PromisesIndex
                promises={promises}
                stats={EMPTY_PROMISE_STATS}
                filters={{ sectors: [], institutions: [], speakers: [], governorates: [], tags: [] }}
                dueSoonDays={14}
            />,
        );

        expect(html).toContain('all-promises-index-heading');
        expect(html).toContain('href="/promises/1"');
        expect(html).toContain('وعد حكومي رقم 1');
        expect(html).toContain('href="/promises/40"');
        expect(html).toContain('وعد حكومي رقم 40');
        expect(html).toContain('href="/promises/45"');
        expect(html).toContain('وعد حكومي رقم 45');
        // Folded, not removed: the list sits in a closed <details>.
        expect(html).toMatch(/<details class=[^>]*><summary[^>]*><div[^>]*><h2 id="all-promises-index-heading"/);
    });

    it('renders all /house member links (#1 and #40+) in SSR HTML despite useProgressiveList', () => {
        const members = makeMembers(45);
        const noop = () => {};
        const html = renderToString(
            <MemberTable2026
                members={members}
                filters={{
                    gov: 'all',
                    gender: 'all',
                    selection: 'all',
                    age: 'all',
                    social: 'all',
                    onGov: noop,
                    onGender: noop,
                    onSelection: noop,
                    onAge: noop,
                    onSocial: noop,
                }}
            />,
        );

        expect(html).toContain('all-house-members-index-heading');
        expect(html).toContain('href="/house/members/1"');
        expect(html).toContain('العضو رقم 1');
        expect(html).toContain('href="/house/members/40"');
        expect(html).toContain('العضو رقم 40');
        expect(html).toContain('href="/house/members/45"');
        expect(html).toContain('العضو رقم 45');
        expect(html).toMatch(/<details class=[^>]*><summary[^>]*><div[^>]*><h2 id="all-house-members-index-heading"/);
    });

    it('renders all /phonebook entities and numbers (#1 and #40+) in SSR HTML despite useProgressiveList', () => {
        const entries = makePhonebookEntries(45);
        const html = renderToString(
            <PhonebookIndex
                initialData={entries}
                categories={[{ id: 'emergency', label_ar: 'طوارئ دمشق', label_en: 'Emergency' }]}
            />,
        );

        expect(html).toContain('all-phonebook-index-heading');
        expect(html).toContain('جهة خدمية رقم 1');
        expect(html).toContain('011-9000001');
        expect(html).toContain('جهة خدمية رقم 40');
        expect(html).toContain('011-9000040');
        expect(html).toContain('جهة خدمية رقم 45');
        expect(html).toContain('011-9000045');
        expect(html).toContain('href="tel:0119000045"');
        expect(html).toContain('href="https://wa.me/0119000045"');
    });

    it('renders all /syofficial entities (#1 and #40+) in SSR HTML despite useProgressiveList', () => {
        const entities = makeOfficialEntities(45);
        const html = renderToString(
            <SyOfficialIndex
                initialData={entities}
                categories={[{ id: 'ministries', label_ar: 'الوزارات', label_en: 'Ministries' }]}
            />,
        );

        expect(html).toContain('all-syofficial-index-heading');
        expect(html).toContain('الجهة الرسمية رقم 1');
        expect(html).toContain('الجهة الرسمية رقم 40');
        expect(html).toContain('href="https://entity40.gov.sy"');
        expect(html).toContain('الجهة الرسمية رقم 45');
    });
});
