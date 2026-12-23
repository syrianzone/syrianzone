import { createElement, Suspense } from 'react';
import ReactDOMServer from 'react-dom/server';
import { createInertiaApp } from '@inertiajs/react';
import { DirectionProvider } from '@radix-ui/react-direction';
import { describe, expect, it } from 'vitest';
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

    return (rendered as unknown as { body: string }).body.replace(/ data-page="[^"]*"/, '');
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

describe('/atlas/nights SSR content & accessibility', () => {
    it('uses the active satellite and its own latest summary on first paint', async () => {
        const fixture = nightsFixture();
        const latest = { ...fixture.months[1], ym: '2026-11', month: 11 };
        const nights = {
            ...fixture, series: 'vj146a3', months: [latest],
            source: { ...fixture.source, satellite: 'NOAA-20', doi: '10.5067/VIIRS/VJ146A3.002' },
        };
        const html = await renderOnServer('Atlas/Nights', {
            nights, seriesOptions: [{ id: 'vnp46a3', satellite: 'Suomi NPP' }, { id: 'vj146a3', satellite: 'NOAA-20' }],
        }, '/atlas/nights?series=vj146a3');
        expect(html).toContain('تشرين الثاني 2026');
        expect(html.replace(/<!-- -->/g, '')).toContain('NOAA-20 · VIIRS');
        expect(html).toContain('series=vnp46a3&amp;month=2026-11');
    });

    it('renders one main and one h1 with the latest month readable before the grid arrives', async () => {
        const html = await renderOnServer('Atlas/Nights', { nights: nightsFixture() }, '/atlas/nights');
        const clean = html.replace(/<!-- -->/g, '');

        expect(clean.match(/<h1[\s>]/g)).toHaveLength(1);
        expect(clean.match(/<main[\s>]/g)).toHaveLength(1);
        expect(clean).toContain('سوريا في الليل');
        expect(clean).toContain('كيف تغيّر ضوء سوريا من الفضاء، شهرًا بشهر.');

        // The latest month's readout, statistics and legend are server-rendered.
        expect(clean).toContain('تشرين الأول 2026');
        expect(clean).toContain('0.62');
        expect(clean).toContain('21.5%');
        expect(clean).toContain('شدة الضوء');
        expect(clean).toContain('المقياس ثابت لكل الأشهر');
        expect(clean).toContain('0.05');
        expect(clean).toContain('150');

        // Honest source and quality labelling, including the DOI and the fixed scale note.
        expect(clean).toContain('10.5067/VIIRS/VNP46A3.002');
        expect(clean).toContain('VNP46A3');
        expect(clean).toContain('DMSP');
        expect(clean).toContain('VIIRS/DNB');

        // The slider names its month for assistive technology; the drawing is hidden.
        expect(clean).toContain('type="range"');
        expect(clean).toContain('بيانات الأشهر');
        expect(clean).toContain('تنزيل بيانات الأشهر');
        expect(clean).toContain('مشاركة صورة الخريطة');
        expect(clean).toContain('نطاق الخريطة');
        expect(clean).toContain('تشرين الأول عبر السنوات');
        expect(clean).not.toContain('العودة إلى الخريطة');
        expect(clean).toContain('المربّعات المضيئة');
        expect(clean).toContain('ضعيفة الجودة');
        expect(clean).toMatch(/<button[^>]*disabled[^>]*>[^<]*<svg[^>]*>/);
        expect(clean).not.toContain('إيقاف مؤقت');
        expect(clean).toContain('aria-valuetext="تشرين الأول 2026"');
        expect(clean).toContain('aria-hidden="true"');
        expect(clean).toContain('جارٍ تحميل بيانات الأشهر');
        expect(clean).toContain('href="/atlas"');
    });

    it('renders the same newest month before restoring a shared comparison', async () => {
        const fixture = nightsFixture();
        const bare = await renderOnServer('Atlas/Nights', { nights: fixture }, '/atlas/nights');
        const shared = await renderOnServer(
            'Atlas/Nights',
            { nights: fixture },
            '/atlas/nights?month=2012-01&base=2026-10&view=change&gov=aleppo',
        );
        expect(shared).toBe(bare);
        expect(shared).toContain('aria-valuetext="تشرين الأول 2026"');
        expect(shared).toContain('role="tablist"');
        expect(shared).toContain('طريقة العرض');
    });

    it('shows a visible empty state with disabled controls and no loading indicator', async () => {
        const fixture = nightsFixture();
        const html = await renderOnServer(
            'Atlas/Nights',
            { nights: { ...fixture, months: [], count: 0 } },
            '/atlas/nights',
        );
        const clean = html.replace(/<!-- -->/g, '');
        expect(clean.match(/<h1[\s>]/g)).toHaveLength(1);
        expect(clean).toContain('سوريا في الليل');
        expect(clean).toContain('لا توجد أشهر متاحة');
        expect(clean).toMatch(/type="range"[^>]*disabled/);
        expect(clean).not.toContain('جارٍ تحميل بيانات الأشهر');
    });

    it('renders a fixed month with playback and stepping disabled', async () => {
        const fixture = nightsFixture();
        const html = await renderOnServer(
            'Atlas/Nights',
            { nights: { ...fixture, months: fixture.months.slice(0, 1), count: 1 } },
            '/atlas/nights',
        );
        expect(html).toContain('aria-valuetext="كانون الثاني 2012"');
        expect(html).toMatch(/type="range"[^>]*disabled/);
    });
});
