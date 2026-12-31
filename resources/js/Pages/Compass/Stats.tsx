import React, { useState } from 'react';
import { Link } from '@inertiajs/react';
import MainLayout from '@/Layouts/MainLayout';
import { PageBody, PageHeader } from '@/Components/layout';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/Components/ui/card';
import { Button } from '@/Components/ui/button';
import { Users, Compass } from 'lucide-react';
import AxisBars from '@/Domain/compass/AxisBars';
import QuestionAverage from '@/Domain/compass/QuestionAverage';
import { STATS_SCOPES, type CompassStatsPayload } from '@/Domain/compass/types';

interface Props {
    stats: CompassStatsPayload;
    personas: { id: string; name: string }[];
}

export default function CompassStats({ stats, personas }: Props) {
    const [scope, setScope] = useState('all');

    const personaName = (id: string) => personas.find((p) => p.id === id)?.name ?? id;

    const spectrum = stats.bySpectrum[scope] ?? stats.bySpectrum.all ?? [];
    const spectrumTotal = spectrum.reduce((s, x) => s + x.count, 0);
    const maxSpectrum = Math.max(1, ...spectrum.map((s) => s.count));
    const axisForScope = stats.axisAverages[scope] ?? stats.axisAverages.all;
    const scopeLabel = STATS_SCOPES.find((s) => s.id === scope)?.label ?? 'الكل';

    return (
        <MainLayout>
            <div dir="rtl">
                <PageHeader
                    breadcrumbs={[
                        { label: 'بوصلة سوريا', href: '/compass' },
                        { label: 'الإحصاءات' },
                    ]}
                    title="إحصاءات بوصلة سوريا"
                    description="أرقام عامة مجهولة الهوية من النتائج التي اختار أصحابها مشاركتها للإحصاء. لا تُعرض أي بيانات فردية ولا معرّفات."
                    actions={
                        <Button asChild variant="outline" size="sm" className="gap-2">
                            <Link href="/compass">
                                <Compass className="h-4 w-4" aria-hidden="true" /> خُض الاختبار
                            </Link>
                        </Button>
                    }
                    divider
                />

                <PageBody className="space-y-6 pt-6">
                    {stats.total === 0 ? (
                        <Card>
                            <CardContent className="py-10 text-center text-muted-foreground">
                                لا توجد إحصاءات بعد.
                            </CardContent>
                        </Card>
                    ) : (
                        <>
                            <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
                                <Card>
                                    <CardContent className="pt-5 flex items-center gap-3">
                                        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                                            <Users className="h-5 w-5" aria-hidden="true" />
                                        </span>
                                        <div>
                                            <p className="text-xs text-muted-foreground">إجمالي المشاركات</p>
                                            <p className="text-xl font-extrabold tabular-nums">{stats.total}</p>
                                        </div>
                                    </CardContent>
                                </Card>
                                {(['short', 'standard', 'full'] as const).map((v) => (
                                    <Card key={v}>
                                        <CardContent className="pt-5">
                                            <p className="text-xs text-muted-foreground">
                                                النسخة {STATS_SCOPES.find((s) => s.id === v)?.label}
                                            </p>
                                            <p className="text-xl font-extrabold tabular-nums">{stats.byVersion[v] ?? 0}</p>
                                        </CardContent>
                                    </Card>
                                ))}
                            </div>

                            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-4">
                                <span className="text-sm text-muted-foreground">عرض المتوسطات حسب طول الاختبار:</span>
                                <div role="group" aria-label="عرض المتوسطات حسب طول الاختبار" className="flex flex-wrap items-center gap-1.5">
                                    {STATS_SCOPES.map((s) => (
                                        <button
                                            key={s.id}
                                            type="button"
                                            aria-pressed={scope === s.id}
                                            onClick={() => setScope(s.id)}
                                            className={`rounded-lg border px-3 py-1.5 text-sm font-bold transition ${
                                                scope === s.id
                                                    ? 'border-primary bg-primary text-primary-foreground'
                                                    : 'border-border bg-card hover:bg-muted/50'
                                            }`}
                                        >
                                            {s.label}
                                        </button>
                                    ))}
                                </div>
                            </div>

                            <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-2">
                                <Card>
                                    <CardHeader className="pb-3">
                                        <CardTitle className="text-base">توزّع الأنماط</CardTitle>
                                        <CardDescription className="text-xs">
                                            {spectrumTotal} مشاركة مصنّفة على الأنماط
                                            {scope !== 'all' && ` (النسخة ${scopeLabel})`}
                                        </CardDescription>
                                    </CardHeader>
                                    <CardContent className="space-y-2">
                                        {spectrum.map((s) => (
                                            <div key={s.id} className="flex items-center gap-2">
                                                <span className="w-40 shrink-0 truncate text-xs">{personaName(s.id)}</span>
                                                <div className="h-2 flex-1 overflow-hidden rounded-full bg-muted">
                                                    <div
                                                        className="h-full rounded-full bg-primary"
                                                        style={{ width: `${(s.count / maxSpectrum) * 100}%` }}
                                                    />
                                                </div>
                                                <span className="w-10 shrink-0 text-end text-xs font-bold tabular-nums">{s.count}</span>
                                            </div>
                                        ))}
                                    </CardContent>
                                </Card>

                                <Card>
                                    <CardHeader className="pb-2">
                                        <CardTitle className="text-base">المتوسط على المحاور</CardTitle>
                                        <CardDescription className="text-xs">
                                            متوسط موضع المشاركين على الأحد عشر محوراً (الاتجاه كما يراه المستخدم).
                                        </CardDescription>
                                    </CardHeader>
                                    <CardContent>
                                        <AxisBars axes={axisForScope} />
                                    </CardContent>
                                </Card>
                            </div>

                            <QuestionAverage questions={stats.questions} scope={scope} scopeLabel={scopeLabel} />
                        </>
                    )}
                </PageBody>
            </div>
        </MainLayout>
    );
}
