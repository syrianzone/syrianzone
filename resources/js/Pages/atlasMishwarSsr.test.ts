import { createElement, Suspense } from 'react';
import ReactDOMServer from 'react-dom/server';
import { createInertiaApp } from '@inertiajs/react';
import { DirectionProvider } from '@radix-ui/react-direction';
import { describe, expect, it } from 'vitest';
import { QueryProvider } from '@/Providers/QueryProvider';
import { GOVERNORATES } from '@/Domain/geography/governorates';

async function renderOnServer(component: string, props: Record<string, unknown>, url: string): Promise<string> {
    const page = {
        component,
        url,
        version: '',
        props: {
            errors: {},
            auth: { user: null },
            dev: { enabled: false, roles: [], currentRole: null },
            sitePopup: null,
            siteNavigation: null,
            ...props,
        },
    };

    const rendered = await createInertiaApp({
        page: page as never,
        render: ReactDOMServer.renderToString,
        resolve: (name: string) => import(`./${name}.tsx`),
        setup: ({ App, props: appProps }) =>
            createElement(
                DirectionProvider,
                { dir: 'rtl' },
                createElement(QueryProvider, null, createElement(Suspense, { fallback: null }, createElement(App, appProps))),
            ),
    });

    return (rendered as unknown as { body: string }).body.replace(/<script data-page="[^"]*"[^>]*>.*?<\/script>/s, '');
}


/** A small `AtlasData::summary()`: the 14 governorates, one district, one DTM release. */
function atlasFixture() {
    const governorates = GOVERNORATES.map((gov) => ({
        id: `gov:${gov.id}`, level: 'governorate', governorate_id: gov.id, name_ar: gov.nameAr, name_en: gov.nameEn,
        status: null, ocha_pcode: gov.pcode, carved_from: null, area_km2: 1000, admin: { counts: { cities: 1, towns: 2, municipalities: 3 } },
    }));
    const district = {
        id: 'dist:aleppo/dayr-hafir', level: 'district', governorate_id: 'aleppo', name_ar: 'دير حافر', name_en: 'Dayr Hafir',
        status: 'new', ocha_pcode: null, carved_from: ['SY0202'], area_km2: 900, admin: { counts: { cities: 1, towns: 0, municipalities: 2, localities: 40, occupied: 0 } },
    };
    const population = Object.fromEntries(governorates.map((unit, i) => [unit.id, 900_000 + i * 100_000]));
    population['gov:aleppo'] = 4_118_000;
    population[district.id] = 150_000;

    return {
        as_of: '2026-12-10',
        datasets: [{
            id: 2, source: 'dtm-baseline', version: 'round-20', publisher_ar: 'مصفوفة تتبع النزوح في المنظمة الدولية للهجرة', publisher_en: 'IOM',
            title_ar: 'تقييم خط الأساس في سوريا، الجولة 20 (أيلول 2026)', landing_url: 'https://data.humdata.org/dataset/syrian-arab-republic-displacement-data-iom-dtm',
            download_url: null, licence: 'CC BY', reference_period: '2026-09', published_at: '2026-12-01', retrieved_at: '2026-12-10',
            method_ar: 'تقديرات المخبرين الرئيسيين.', caveat_ar: 'تقديرات وليست تعداداً.',
        }],
        indicators: [{
            key: 'population_total', group: 'population', source: 'dtm-baseline', label_ar: 'عدد السكان (تقدير)', unit_ar: 'نسمة',
            kind: 'count', scale: 'sequential', breaks: { governorate: [1_100_000, 1_400_000, 1_600_000, 2_300_000], district: [120_000, 180_000, 300_000, 590_000] }, decimals: 0,
        }],
        units: [...governorates, district],
        values: { population_total: population },
        estimated: {},
    };
}

describe('atlas and mishwar SSR content & crawlability', () => {
    it('renders /atlas whole on the server: a coloured map, its legend, the list, the table and the sources', async () => {
        const html = await renderOnServer('Atlas/Index', { atlas: atlasFixture() }, '/atlas');

        const cleanHtml = html.replace(/<!-- -->/g, '');
        expect(cleanHtml.match(/<h1[\s>]/g)).toHaveLength(1);
        expect(cleanHtml.match(/<main[\s>]/g)).toHaveLength(1);
        expect(cleanHtml).toContain('أطلس سوريا');

        // No loading screen: the map is coloured and the figures are there on first paint.
        expect(cleanHtml).not.toContain('جاري تحميل');
        expect(cleanHtml).not.toContain('animate-spin');
        expect(cleanHtml).toContain('fill-atlas-seq-');
        // The legend, from the same breaks as the fills.
        expect(cleanHtml).toContain('أقل من 1.1 مليون');
        expect(cleanHtml).toContain('لا بيانات');
        // The ranked list and the full table.
        expect(cleanHtml).toContain('aria-current');
        expect(cleanHtml).toContain('4,118,000');
        expect(cleanHtml).toContain('دير حافر');
        // The sources, with the release's publisher and its link.
        expect(cleanHtml).toContain('id="source-dtm-baseline"');
        expect(cleanHtml).toContain('https://data.humdata.org/dataset/syrian-arab-republic-displacement-data-iom-dtm');

        // Crawlable internal links to all 14 governorate profile pages
        for (const gov of GOVERNORATES) {
            expect(cleanHtml).toContain(`href="/governorates/${gov.id}"`);
        }
    });

    it('keeps exactly one h1 and one main on /atlas before anything is imported', async () => {
        const html = await renderOnServer(
            'Atlas/Index',
            { atlas: { as_of: null, datasets: [], indicators: [], units: [], values: {}, estimated: {} } },
            '/atlas',
        );

        const cleanHtml = html.replace(/<!-- -->/g, '');
        expect(cleanHtml.match(/<h1[\s>]/g)).toHaveLength(1);
        expect(cleanHtml.match(/<main[\s>]/g)).toHaveLength(1);
        expect(cleanHtml).toContain('لم تُستورد بيانات الأطلس بعد');
    });

    it('renders /mishwar with approved place links, governorate hub links, and no empty-state text on SSR', async () => {
        const html = await renderOnServer(
            'Places/Index',
            {
                initialPlaces: {
                    data: [
                        {
                            id: 12,
                            name: 'قلعة حلب',
                            category: 'historical',
                            description: 'معلم تاريخي في قلب حلب.',
                            lat: 36.1992,
                            lng: 37.1626,
                            thumb_url: null,
                            saves_count: 14,
                            url: '/mishwar/12-%D9%82%D9%84%D8%B9%D8%A9-%D8%AD%D9%84%D8%A8',
                        },
                        {
                            id: 34,
                            name: 'نواعير حماة',
                            category: 'historical',
                            description: 'نواعير تاريخية على نهر العاصي.',
                            lat: 35.1318,
                            lng: 36.7578,
                            thumb_url: null,
                            saves_count: 9,
                            url: '/mishwar/34-%D9%86%D9%88%D8%A7%D8%B9%D9%8A%D8%B1-%D8%AD%D9%85%D8%A7%D8%A9',
                        },
                    ],
                    current_page: 1,
                    last_page: 2,
                    total: 25,
                },
                governorateHubs: [
                    { id: 'aleppo', name_ar: 'حلب', count: 12, url: '/mishwar/aleppo' },
                    { id: 'hama', name_ar: 'حماة', count: 8, url: '/mishwar/hama' },
                ],
            },
            '/mishwar',
        );

        const cleanHtml = html.replace(/<!-- -->/g, '');
        expect(cleanHtml.match(/<h1[\s>]/g)).toHaveLength(1);
        expect(cleanHtml.match(/<main[\s>]/g)).toHaveLength(1);

        // Places and crawlable detail links are rendered on SSR
        expect(cleanHtml).toContain('قلعة حلب');
        expect(cleanHtml).toContain('نواعير حماة');
        expect(cleanHtml).toContain('href="/mishwar/12-%D9%82%D9%84%D8%B9%D8%A9-%D8%AD%D9%84%D8%A8"');
        expect(cleanHtml).toContain('href="/mishwar/34-%D9%86%D9%88%D8%A7%D8%B9%D9%8A%D8%B1-%D8%AD%D9%85%D8%A7%D8%A9"');

        // Crawlable governorate hub links are rendered on SSR
        expect(cleanHtml).toContain('href="/mishwar/aleppo"');
        expect(cleanHtml).toContain('href="/mishwar/hama"');

        // Must NOT show empty state or loading spinner
        expect(cleanHtml).not.toContain('لا توجد أماكن');
        expect(cleanHtml).not.toContain('animate-spin');
    });
});
