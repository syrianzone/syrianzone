import { useMemo, useState } from 'react';
import { router } from '@inertiajs/react';
import { PencilLine } from 'lucide-react';
import { WorldMapFocusToggle, WorldMapSvg, type WorldMapFocus } from '@/Components/map/WorldMapSvg';
import { Button } from '@/Components/ui/button';
import { Card, CardContent } from '@/Components/ui/card';
import { resourceCountLabel } from '../_lib/plural';
import type { AbroadCountry } from '../_lib/types';

function missionLabel(count: number): string {
    if (count === 0) return 'بلا بعثة سورية في قائمة الخارجية';
    if (count === 1) return 'بعثة سورية واحدة';
    if (count === 2) return 'بعثتان سوريتان';
    return `${count} بعثات سورية`;
}

function regionNameAr(iso: string): string {
    try {
        const display = new Intl.DisplayNames(['ar'], { type: 'region' });
        return display.of(iso.toUpperCase()) ?? iso.toUpperCase();
    } catch {
        return iso.toUpperCase();
    }
}

export interface UncoveredCountrySelection {
    iso: string;
    name: string;
}

/**
 * Interactive world map for `/abroad`: defaults to the MENA + Europe corridor
 * where covered host countries sit, navigates directly to `/abroad/{slug}` on
 * click, syncs hover state with the country card grid, and invites suggestions
 * when an uncovered country is clicked.
 */
export default function AbroadWorldMap({
    countries,
    activeIso,
    onHoverIso,
    onSuggestCountry,
}: {
    countries: AbroadCountry[];
    activeIso: string | null;
    onHoverIso: (iso: string | null) => void;
    onSuggestCountry: (country: UncoveredCountrySelection) => void;
}) {
    const [focus, setFocus] = useState<WorldMapFocus>('region');
    const [uncoveredCountry, setUncoveredCountry] = useState<UncoveredCountrySelection | null>(null);

    const byIso = useMemo(() => {
        const map = new Map<string, AbroadCountry>();
        for (const country of countries) {
            map.set(country.iso2.toUpperCase(), country);
        }
        return map;
    }, [countries]);

    const activeCountry = activeIso ? byIso.get(activeIso.toUpperCase()) ?? null : null;

    return (
        <Card className="border-border bg-card">
            <CardContent className="space-y-3 p-4 sm:p-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="min-h-[28px] text-sm">
                        {activeCountry ? (
                            <span className="inline-flex flex-wrap items-center gap-2 font-semibold text-foreground">
                                <span>السوريون في {activeCountry.name_ar}</span>
                                <span className="text-muted-foreground">·</span>
                                <span className="text-xs font-normal text-muted-foreground">
                                    {resourceCountLabel(activeCountry.resource_count)} ·{' '}
                                    {missionLabel(activeCountry.mission_count)}
                                </span>
                            </span>
                        ) : uncoveredCountry ? (
                            <span className="inline-flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                                <span>لا يوجد دليل لـ {uncoveredCountry.name} بعد.</span>
                                <Button
                                    type="button"
                                    variant="link"
                                    size="sm"
                                    onClick={() => onSuggestCountry(uncoveredCountry)}
                                    className="h-auto gap-1 p-0 text-xs font-semibold text-primary"
                                >
                                    <PencilLine className="size-3.5" aria-hidden="true" />
                                    <span>اقترح إضافته</span>
                                </Button>
                            </span>
                        ) : (
                            <span className="text-xs text-muted-foreground">
                                اضغط على أي بلد ملوّن لفتح دليله، أو مرّر للمعاينة السريعة.
                            </span>
                        )}
                    </div>

                    <WorldMapFocusToggle focus={focus} onChange={setFocus} />
                </div>

                <WorldMapSvg
                    focus={focus}
                    activeIso={activeIso}
                    getCountryClass={(iso) => {
                        if (byIso.has(iso)) {
                            return activeIso === iso ? 'fill-atlas-seq-5' : 'fill-atlas-seq-4';
                        }
                        if (iso === 'SY') {
                            return 'fill-atlas-seq-2';
                        }
                        return 'fill-atlas-none';
                    }}
                    isInteractive={(iso) => iso !== 'SY'}
                    onHover={(iso) => {
                        if (iso && byIso.has(iso)) {
                            onHoverIso(iso);
                        } else {
                            onHoverIso(null);
                        }
                    }}
                    onSelect={(iso) => {
                        const match = byIso.get(iso);
                        if (match) {
                            setUncoveredCountry(null);
                            router.visit(`/abroad/${match.slug}`);
                            return;
                        }
                        if (iso !== 'SY') {
                            const upper = iso.toUpperCase();
                            setUncoveredCountry({ iso: upper, name: regionNameAr(upper) });
                        }
                    }}
                />

                <div className="flex flex-wrap items-center gap-4 text-xs text-muted-foreground">
                    <span className="inline-flex items-center gap-1.5">
                        <span
                            className="h-2.5 w-2.5 rounded-xs border border-border/60 bg-atlas-seq-4"
                            aria-hidden="true"
                        />
                        <span>بلدان لها دليل منشور ({countries.length})</span>
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                        <span
                            className="h-2.5 w-2.5 rounded-xs border border-border/60 bg-atlas-seq-2"
                            aria-hidden="true"
                        />
                        <span>سوريا</span>
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                        <span
                            className="h-2.5 w-2.5 rounded-xs border border-border/60 bg-atlas-none"
                            aria-hidden="true"
                        />
                        <span>بلدان أخرى (قريباً أو باقتراحك)</span>
                    </span>
                </div>
            </CardContent>
        </Card>
    );
}
