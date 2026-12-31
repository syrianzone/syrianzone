import { createElement, Suspense } from 'react';
import ReactDOMServer from 'react-dom/server';
import { createInertiaApp } from '@inertiajs/react';
import { DirectionProvider } from '@radix-ui/react-direction';
import { beforeAll, describe, expect, it } from 'vitest';
import { QueryProvider } from '@/Providers/QueryProvider';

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

function nightsFixture() {
    const months = [
        {
            ym: '2012-01',
            year: 2012,
            month: 1,
            mean_radiance: 1.234,
            lit_share: 0.3,
            max_radiance: 120.4,
            valid_share: 0.98,
            inside_cells: 11_633,
        },
        {
            ym: '2026-10',
            year: 2026,
            month: 10,
            mean_radiance: 0.616,
            lit_share: 0.2146,
            max_radiance: 267.193,
            valid_share: 1,
            inside_cells: 11_633,
        },
    ];
    return {
        version: 1,
        title_ar: 'سوريا في الليل',
        standfirst_ar: 'كيف تغيّر ضوء سوريا من الفضاء، شهرًا بشهر.',
        series: 'vnp46a3',
        generated_at: '2026-12-17T00:00:00+00:00',
        source: {
            satellite: 'Suomi NPP',
            instrument: 'VIIRS',
            name_ar: 'NASA Black Marble — VNP46A3',
            name_en: 'NASA Black Marble VNP46A3 (Monthly, Collection 2.0)',
            variable: 'AllAngle_Composite_Snow_Free',
            quality_variable: 'AllAngle_Composite_Snow_Free_Quality',
            units: 'nW/cm²/sr',
            units_ar: 'نانوواط/سم²/ستراديان',
            resolution: '15 ثانية قوسية (~500 م)',
            agency_ar: 'الإدارة الوطنية للملاحة الجوية والفضاء (NASA) عبر LAADS DAAC',
            doi: '10.5067/VIIRS/VNP46A3.002',
            url: 'https://doi.org/10.5067/VIIRS/VNP46A3.002',
            licence_ar: 'بيانات NASA المفتوحة',
        },
        method_ar: 'شبكة شهرية موحّدة فوق إطار خريطة الأطلس.',
        grid: {
            cols: 2,
            rows: 2,
            west: 33.063,
            east: 44.151,
            south: 31.127,
            north: 38.684,
            cell_lon: 5.5,
            cell_lat: 3.5,
            frame_width: 1000,
            frame_height: 831,
            bytes_per_month: 4,
            packed_asset: '/assets/atlas/nights/grid.bin?v=test',
            packed_bytes: 10,
            packed_sha256: 'test',
            encoding: 'zlib',
        },
        lut: {
            values: Array.from({ length: 256 }, (_, code) => (code === 0 || code === 255 ? 0 : code)),
            nodata: 255,
            min: 0.002,
            max: 3000,
        },
        display: { min: 0.05, max: 150 },
        months,
        skipped_months: [],
        tiles: ['h21v05', 'h22v05'],
        count: months.length,
    };
}

const clean = (html: string) => html.replace(/<!-- -->/g, '');
/** The bare address renders the dark-sky view, so the lights record is rendered on its own. */
const renderLights = async (props: Record<string, unknown>) =>
    clean(await renderOnServer('Atlas/_components/NightsLights', { onLeave: () => undefined, ...props }, '/atlas/nights'));

describe('/atlas/nights SSR content & accessibility', () => {
    // The first import compiles the whole layout, which can outlast one test's timeout in a full run.
    beforeAll(() => renderOnServer('Atlas/Nights', { nights: nightsFixture() }, '/atlas/nights'), 30_000);

    it('answers the dark-sky question before any JavaScript runs', async () => {
        const html = clean(await renderOnServer('Atlas/Nights', { nights: nightsFixture() }, '/atlas/nights'));
        expect(html.match(/<h1[\s>]/g)).toHaveLength(1);
        expect(html.match(/<main[\s>]/g)).toHaveLength(1);
        expect(html).toContain('سوريا في الليل');
        expect(html).toContain('href="/atlas"');
        expect(html).toMatch(/aria-selected="true"[^>]*>السماء المظلمة/);
        expect(html).toMatch(/\d+% من مساحة سوريا سماؤها مظلمة/);
        for (const name of ['مظلمة جدًا', 'متوسطة', 'مضاءة', 'سماء مدينة']) expect(html).toContain(name);
        expect(html).toContain('الألغام');
        expect(html).toContain('10.1016/j.jqsrt.2018.04.028');
        expect(html).toContain('تشرين الثاني 2025');
        expect(html).not.toContain('مشاركة صورة');
    });

    it('renders the same page for a shared comparison before it restores the link', async () => {
        const nights = nightsFixture();
        const bare = await renderOnServer('Atlas/Nights', { nights }, '/atlas/nights');
        expect(await renderOnServer('Atlas/Nights', { nights }, '/atlas/nights?month=2012-01&base=2026-10&view=change&gov=aleppo')).toBe(bare);
    });

    it('uses the active satellite and its own latest summary', async () => {
        const fixture = nightsFixture();
        const latest = { ...fixture.months[1], ym: '2026-11', month: 11 };
        const html = await renderLights({
            nights: {
                ...fixture, series: 'vj146a3', months: [latest],
                source: { ...fixture.source, satellite: 'NOAA-20', doi: '10.5067/VIIRS/VJ146A3.002' },
            },
            seriesOptions: [{ id: 'vnp46a3', satellite: 'Suomi NPP' }, { id: 'vj146a3', satellite: 'NOAA-20' }],
        });
        expect(html).toContain('تشرين الثاني 2026');
        expect(html).toContain('القمر الصناعي <bdi dir="ltr">NOAA-20</bdi>');
        expect(html).toContain('series=vnp46a3&amp;month=2026-11');
    });

    it('has the latest month readable before the grid arrives', async () => {
        const html = await renderLights({ nights: nightsFixture() });
        for (const text of [
            'تشرين الأول 2026', '0.62', '21.5%', 'شدة الضوء', 'المقياس ثابت لكل الأشهر', '0.05', '150',
            '10.5067/VIIRS/VNP46A3.002', 'VNP46A3', 'DMSP', 'VIIRS/DNB', 'type="range"', 'بيانات أكثر', 'بيانات الأشهر',
            'تنزيل بيانات الأشهر', 'نطاق الخريطة', 'تشرين الأول عبر السنوات', 'المربّعات المضيئة', 'ضعيفة الجودة',
            'aria-valuetext="تشرين الأول 2026"', 'جارٍ تحميل بيانات الأشهر',
        ]) expect(html, text).toContain(text);
        for (const text of ['العودة إلى الخريطة', 'إيقاف مؤقت', 'مشاركة صورة']) expect(html, text).not.toContain(text);
        expect(html).toMatch(/<button[^>]*disabled[^>]*>[^<]*<svg[^>]*>/);
    });

    it('shows an empty state with disabled controls and no loading indicator', async () => {
        const html = await renderLights({ nights: { ...nightsFixture(), months: [], count: 0 } });
        expect(html).toContain('لا توجد أشهر متاحة');
        expect(html).toMatch(/type="range"[^>]*disabled/);
        expect(html).not.toContain('جارٍ تحميل بيانات الأشهر');
        expect(html).not.toContain('مقارنة شهرين');
    });

    it('renders a fixed month with playback and stepping disabled', async () => {
        const fixture = nightsFixture();
        const html = await renderLights({ nights: { ...fixture, months: fixture.months.slice(0, 1), count: 1 } });
        expect(html).toContain('aria-valuetext="كانون الثاني 2012"');
        expect(html).toMatch(/type="range"[^>]*disabled/);
    });
});
