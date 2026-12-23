import { useMemo, useState } from 'react';
import { SplitLayout } from '@/Components/layout';
import { WorldMapFocusToggle, WorldMapSvg, type WorldMapFocus } from '@/Components/map/WorldMapSvg';
import { formatArabicCount } from '@/Lib/arabicCount';
import { formatNumber } from '@/Lib/number';
import { cn } from '@/Lib/utils';
import type { Ga4CountriesPayload, Ga4CountryStat } from './types';

const SEQ_FILL_CLASSES = [
    'fill-atlas-seq-1',
    'fill-atlas-seq-2',
    'fill-atlas-seq-3',
    'fill-atlas-seq-4',
    'fill-atlas-seq-5',
] as const;

const SEQ_BG_CLASSES = [
    'bg-atlas-seq-1',
    'bg-atlas-seq-2',
    'bg-atlas-seq-3',
    'bg-atlas-seq-4',
    'bg-atlas-seq-5',
] as const;

const VISITOR_FORMS = {
    one: 'زائر واحد',
    two: 'زائران',
    few: 'زوار',
    many: 'زائراً',
    hundred: 'زائر',
} as const;

const COUNTRY_FORMS = {
    one: 'دولة واحدة',
    two: 'دولتان',
    few: 'دول',
    many: 'دولة',
} as const;

function classify(users: number, breaks: readonly number[]): number {
    for (let i = 0; i < breaks.length; i++) {
        if (users < breaks[i]) return i;
    }
    return Math.min(breaks.length, 4);
}

/**
 * Interactive Equal Earth choropleth world map showing 30-day visitor
 * distribution using Syrian Zone's contrast-verified `atlas-seq-1..5` tokens.
 */
export function VisitorsWorldMap({ countries }: { countries: Ga4CountriesPayload }) {
    const [focus, setFocus] = useState<WorldMapFocus>('world');
    const [activeIso, setActiveIso] = useState<string | null>(null);
    const [pinnedIso, setPinnedIso] = useState<string | null>(null);
    const [showAllCountries, setShowAllCountries] = useState(false);

    const byIso = useMemo(() => {
        const map = new Map<string, Ga4CountryStat>();
        for (const item of countries.items) {
            map.set(item.id, item);
        }
        return map;
    }, [countries.items]);

    const breaks = countries.breaks.length === 4 ? countries.breaks : [25, 100, 500, 2500];
    const displayedIso = activeIso ?? pinnedIso;
    const activeCountry = displayedIso ? byIso.get(displayedIso) ?? null : null;
    const visibleCountries = showAllCountries ? countries.items : countries.items.slice(0, 10);
    const maxUsers = Math.max(1, ...countries.items.map((c) => c.users));

    const legendRanges = [
        `10–${formatNumber(breaks[0] - 1, 0)}`,
        `${formatNumber(breaks[0], 0)}–${formatNumber(breaks[1] - 1, 0)}`,
        `${formatNumber(breaks[1], 0)}–${formatNumber(breaks[2] - 1, 0)}`,
        `${formatNumber(breaks[2], 0)}–${formatNumber(breaks[3] - 1, 0)}`,
        `${formatNumber(breaks[3], 0)}+`,
    ];

    const mapNode = (
        <div className="space-y-3">
            {/* Top readout bar + region focus toggle */}
            <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="min-h-[28px] text-sm">
                    {activeCountry ? (
                        <span className="inline-flex flex-wrap items-center gap-2 font-semibold text-foreground">
                            <span>{activeCountry.name}</span>
                            <span className="text-muted-foreground">·</span>
                            <span className="text-primary">
                                {formatArabicCount(activeCountry.users, VISITOR_FORMS)}
                            </span>
                            <span className="text-xs font-normal text-muted-foreground">
                                (<span dir="ltr" className="tabular-nums">{formatNumber(activeCountry.share, 1)}%</span>)
                            </span>
                        </span>
                    ) : (
                        <span className="text-xs text-muted-foreground">
                            {countries.domestic_share !== null && countries.diaspora_share !== null ? (
                                <>
                                    داخل سوريا:{' '}
                                    <strong className="text-foreground">
                                        <span dir="ltr" className="tabular-nums">
                                            {formatNumber(countries.domestic_share, 1)}%
                                        </span>
                                    </strong>
                                    {' · '}خارج سوريا:{' '}
                                    <strong className="text-foreground">
                                        <span dir="ltr" className="tabular-nums">
                                            {formatNumber(countries.diaspora_share, 1)}%
                                        </span>
                                    </strong>{' '}
                                    عبر {formatArabicCount(Math.max(0, countries.total_countries - 1), COUNTRY_FORMS)}
                                </>
                            ) : (
                                'مرّر أو اضغط على أي دولة لعرض عدد الزوار'
                            )}
                        </span>
                    )}
                </div>

                <WorldMapFocusToggle focus={focus} onChange={setFocus} />
            </div>

            {/* Interactive SVG Choropleth */}
            <WorldMapSvg
                focus={focus}
                activeIso={displayedIso}
                getCountryClass={(iso) => {
                    const stat = byIso.get(iso);
                    return stat ? SEQ_FILL_CLASSES[classify(stat.users, breaks)] : 'fill-atlas-none';
                }}
                isInteractive={(iso) => byIso.has(iso)}
                onHover={setActiveIso}
                onSelect={(iso) => setPinnedIso((prev) => (prev === iso ? null : iso))}
            />

            {/* Legend + VPN transparency note */}
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                <div className="flex flex-wrap items-center gap-2.5">
                    {legendRanges.map((range, idx) => (
                        <span key={range} className="inline-flex items-center gap-1">
                            <span
                                className={cn('h-2.5 w-2.5 rounded-xs border border-border/60', SEQ_BG_CLASSES[idx])}
                                aria-hidden="true"
                            />
                            <span dir="ltr" className="tabular-nums">
                                {range}
                            </span>
                        </span>
                    ))}
                    <span className="inline-flex items-center gap-1">
                        <span
                            className="h-2.5 w-2.5 rounded-xs border border-border/60 bg-atlas-none"
                            aria-hidden="true"
                        />
                        <span>أقل من 10</span>
                    </span>
                </div>
            </div>

            <p className="text-xs leading-relaxed text-muted-foreground">
                تعتمد بيانات الدول على الموقع التقريبي للاتصال، وقد يتأثر توزيع بعض الدول باستخدام شبكات VPN.
                {countries.other_countries_count > 0
                    ? ` (تُحجب الدول التي يقل عدد زوارها عن 10 حفاظاً على الخصوصية، وعددها ${formatArabicCount(countries.other_countries_count, COUNTRY_FORMS)}.)`
                    : ''}
            </p>
        </div>
    );

    const countriesAside = (
        <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-foreground">أبرز الدول زيارةً</h3>
                {countries.items.length > 10 ? (
                    <button
                        type="button"
                        onClick={() => setShowAllCountries((prev) => !prev)}
                        className="rounded-sm text-xs font-semibold text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                        {showAllCountries ? 'عرض أبرز 10' : `عرض الكل (${formatNumber(countries.items.length, 0)})`}
                    </button>
                ) : null}
            </div>
            <ul className={cn('space-y-2', showAllCountries && 'max-h-[420px] overflow-y-auto pe-1')}>
                {visibleCountries.map((country) => {
                    const isActive = displayedIso === country.id;
                    const logRatio = Math.log10(country.users + 1) / Math.log10(maxUsers + 1);
                    const widthPct = Math.max(8, Math.round(logRatio * 100));

                    return (
                        <li key={country.id}>
                            <button
                                type="button"
                                onMouseEnter={() => setActiveIso(country.id)}
                                onMouseLeave={() => setActiveIso(null)}
                                onFocus={() => setActiveIso(country.id)}
                                onBlur={() => setActiveIso(null)}
                                onClick={() => setPinnedIso((prev) => (prev === country.id ? null : country.id))}
                                className={cn(
                                    'w-full rounded-lg px-2 py-1.5 text-start transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                                    isActive ? 'bg-muted/70' : 'hover:bg-muted/40',
                                )}
                            >
                                <div className="flex items-baseline justify-between gap-2 text-xs">
                                    <span className="truncate font-semibold text-foreground">{country.name}</span>
                                    <span className="shrink-0 font-bold text-foreground">
                                        <span dir="ltr" className="tabular-nums">
                                            {formatNumber(country.users, 0)}
                                        </span>
                                        <span className="ms-1 font-normal text-muted-foreground">
                                            (<span dir="ltr" className="tabular-nums">{formatNumber(country.share, 1)}%</span>)
                                        </span>
                                    </span>
                                </div>
                                <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-muted">
                                    <div
                                        className="h-full rounded-full bg-primary transition-all"
                                        style={{ width: `${widthPct}%` }}
                                    />
                                </div>
                            </button>
                        </li>
                    );
                })}
            </ul>
        </div>
    );

    return <SplitLayout aside={countriesAside}>{mapNode}</SplitLayout>;
}
