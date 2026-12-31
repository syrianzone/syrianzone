import React, { useEffect, useState } from 'react';
import { Link } from '@inertiajs/react';
import { apiErrorMessage } from '@/Lib/api';
import { pollsApi } from '@/Domain/polls/api';
import { notify } from '@/Lib/notify';
import { Card, CardContent } from "@/Components/ui/card";
import { Alert, AlertDescription, AlertTitle } from "@/Components/ui/alert";
import { AlertCircleIcon, Vote } from "lucide-react";
import { TierAvatar as Avatar } from "@/Domain/polls/TierAvatar";
import { Badge } from "@/Components/ui/badge";
import { Button } from "@/Components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/Components/ui/tabs";
import { TimeseriesChart } from "@/Pages/Polls/_components/TimeseriesChart";
import MainLayout from '@/Layouts/MainLayout';
import { PageBody, PageHeader } from '@/Components/layout';

type StatusFilter = "active" | "former" | "all";

// Canonical vocabulary: active | former | all. 'archived' (the DB value) is
// accepted by the API as an alias and normalized here for shareable URLs.
function normalizeStatus(v: unknown): StatusFilter {
    if (v === "former" || v === "archived") return "former";
    if (v === "all") return "all";
    return "active";
}

function initialStatus(props: LeaderboardData): StatusFilter {
    if (typeof window !== "undefined") {
        const q = new URLSearchParams(window.location.search).get("status");
        if (q) return normalizeStatus(q);
    }
    return normalizeStatus(props.status);
}

function timeAgo(iso?: string | null): string | null {
    if (!iso) return null;
    const t = new Date(iso).getTime();
    if (Number.isNaN(t)) return null;
    const s = Math.max(0, Math.floor((Date.now() - t) / 1000));
    if (s < 60) return "قبل لحظات";
    const m = Math.floor(s / 60);
    if (m < 60) return `قبل ${m} د`;
    const h = Math.floor(m / 60);
    if (h < 24) return `قبل ${h} س`;
    const d = Math.floor(h / 24);
    return `قبل ${d} يوم`;
}

interface LeaderboardEntry {
    candidateId: string;
    name: string;
    title?: string | null;
    imageUrl?: string | null;
    votes: number;
    score: number;
    avg: number;
    rank: number;
    status?: "active" | "archived";
    termStartedAt?: string | null;
    termEndedAt?: string | null;
    archiveReason?: string | null;
    successorId?: string | null;
}

interface LeaderboardGroup {
    id: string;
    name: string;
    key?: string | null;
    /** Server-normalized rankings key (e.g. the `minister` group ranks under `ministers`). */
    rankingKey?: string;
    isDefault?: boolean;
}

interface LeaderboardData {
    poll: { id: string; title: string; slug?: string };
    status?: string;
    generated_at?: string | null;
    groups?: LeaderboardGroup[];
    /** One ranked list per published category, under its `rankingKey`. */
    rankings: Record<string, LeaderboardEntry[]>;
    /** Each ranked candidate's daily series, under the candidate id. */
    history: Record<string, Array<{ date: string; votes: number; score: number }>>;
}

interface LeaderboardProps extends LeaderboardData {}

function formatNumberKM(n: number): string {
    if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
    if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
    return String(n);
}

// The tabs are the *published* categories the server sent. A disabled category
// is not in `groups`, so it gets no tab and its rows are never read.
function publishedGroups(data: LeaderboardData): LeaderboardGroup[] {
    return Array.isArray(data.groups) ? data.groups : [];
}

function groupKey(group: LeaderboardGroup): string {
    return group.rankingKey || group.key || group.id;
}

function rowsFor(data: LeaderboardData, group: LeaderboardGroup): LeaderboardEntry[] {
    return data.rankings?.[groupKey(group)] ?? [];
}

function buildSuccessorIndex(groups: LeaderboardGroup[], data: LeaderboardData): Record<string, string> {
    const index: Record<string, string> = {};
    for (const group of groups) {
        for (const row of rowsFor(data, group)) index[row.candidateId] = row.name;
    }
    return index;
}

function FormerBadge({ row, successorName }: { row: LeaderboardEntry; successorName?: string }) {
    if (row.status !== "archived") return null;
    return (
        <div className="mt-1 flex flex-wrap items-center gap-1 text-[11px] text-muted-foreground">
            <Badge variant="secondary" className="text-[10px] px-1.5 py-0">سابق</Badge>
            {row.termEndedAt && <span>حتى {row.termEndedAt}</span>}
            {row.archiveReason && <span>· {row.archiveReason}</span>}
            {successorName && <span>· خلفه {successorName}</span>}
        </div>
    );
}

function LeaderboardTable({
    rows,
    title,
    successorIndex,
}: {
    rows: LeaderboardEntry[];
    title: string;
    successorIndex: Record<string, string>;
}) {
    if (!rows.length) return null;
    return (
        <div className="mb-8">
            <h2 className="font-semibold mb-2">{title}</h2>
            <Card>
                <CardContent className="p-0">
                    <div className="overflow-x-auto">
                        <table className="w-full text-sm">
                            <caption className="sr-only">{title}</caption>
                            <thead>
                                <tr className="border-b border-border">
                                    <th scope="col" className="p-3 text-start w-12">#</th>
                                    <th scope="col" className="p-3 text-start">المسؤول</th>
                                    <th scope="col" className="p-3 text-start w-20">النقاط</th>
                                    <th scope="col" className="p-3 text-start w-16">الأصوات</th>
                                    <th scope="col" className="p-3 text-start w-20">المعدّل</th>
                                </tr>
                            </thead>
                            <tbody>
                                {rows.map((r) => {
                                    const isFormer = r.status === "archived";
                                    return (
                                        <tr
                                            key={r.candidateId}
                                            className={`border-b border-border last:border-0 ${isFormer ? "bg-muted/35" : ""}`}
                                        >
                                            <td className="p-3 tabular-nums">#{r.rank}</td>
                                            <td className="p-3">
                                                <div className="flex items-center gap-2">
                                                    <Avatar src={r.imageUrl || ""} alt={r.name} size={28} />
                                                    <div>
                                                        <div className="text-sm">{r.name}</div>
                                                        {r.title && <div className="text-xs text-muted-foreground">{r.title}</div>}
                                                        <FormerBadge
                                                            row={r}
                                                            successorName={r.successorId ? successorIndex[r.successorId] : undefined}
                                                        />
                                                    </div>
                                                </div>
                                            </td>
                                            <td className="p-3 tabular-nums">{formatNumberKM(r.score)}</td>
                                            <td className="p-3 tabular-nums">{formatNumberKM(r.votes)}</td>
                                            <td className="p-3 tabular-nums">{r.avg.toFixed(2)}</td>
                                        </tr>
                                    );
                                })}
                            </tbody>
                        </table>
                    </div>
                </CardContent>
            </Card>
        </div>
    );
}

function Top3Podium({ rows, title }: { rows: LeaderboardEntry[]; title: string }) {
    if (rows.length < 3) return null;
    const [first, second, third] = rows;
    return (
        <Card className="mb-8">
            <CardContent className="p-6">
                <h2 className="font-semibold mb-5 text-center text-muted-foreground">{title}</h2>
                <div className="grid grid-cols-3 items-end justify-items-center gap-4 max-w-2xl mx-auto">
                    <div className="flex flex-col items-center">
                        <div className="relative">
                            <Avatar src={second.imageUrl || ""} alt={second.name} size={48} />
                            <span className="absolute -top-1 -start-1 h-5 w-5 rounded-full bg-primary text-primary-foreground text-[10px] font-bold border border-background flex items-center justify-center">2</span>
                        </div>
                        <div className="text-sm mt-1 text-center leading-tight mb-2">{second.name}</div>
                        {second.title && <div className="text-xs text-muted-foreground text-center">{second.title}</div>}
                    </div>
                    <div className="flex flex-col items-center">
                        <div className="relative">
                            <Avatar src={first.imageUrl || ""} alt={first.name} size={64} />
                            <span className="absolute -top-1 -start-1 h-6 w-6 rounded-full bg-primary text-primary-foreground text-[10px] font-bold border border-background flex items-center justify-center">1</span>
                        </div>
                        <div className="font-medium mt-1 text-center leading-tight mb-2">{first.name}</div>
                        {first.title && <div className="text-xs text-muted-foreground text-center">{first.title}</div>}
                    </div>
                    <div className="flex flex-col items-center">
                        <div className="relative">
                            <Avatar src={third.imageUrl || ""} alt={third.name} size={48} />
                            <span className="absolute -top-1 -start-1 h-5 w-5 rounded-full bg-primary text-primary-foreground text-[10px] font-bold border border-background flex items-center justify-center">3</span>
                        </div>
                        <div className="text-sm mt-1 text-center leading-tight mb-2">{third.name}</div>
                        {third.title && <div className="text-xs text-muted-foreground text-center">{third.title}</div>}
                    </div>
                </div>
            </CardContent>
        </Card>
    );
}

function StatusToggle({ value, onChange }: { value: StatusFilter; onChange: (v: StatusFilter) => void }) {
    const options: { value: StatusFilter; label: string }[] = [
        { value: "active", label: "الحاليون" },
        { value: "former", label: "السابقون" },
        { value: "all", label: "الكل" },
    ];
    return (
        <div role="group" aria-label="المسؤولون المعروضون" className="inline-flex rounded-md border border-border bg-background p-0.5 text-sm">
            {options.map((o) => (
                <button
                    key={o.value}
                    type="button"
                    aria-pressed={value === o.value}
                    onClick={() => onChange(o.value)}
                    className={`px-3 py-1 rounded-sm transition-colors ${
                        value === o.value ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-muted hover:text-foreground"
                    }`}
                >
                    {o.label}
                </button>
            ))}
        </div>
    );
}

export default function Leaderboard(initialProps: LeaderboardProps) {
    const [data, setData] = useState<LeaderboardData>(initialProps);
    const [loading, setLoading] = useState(false);
    const [status, setStatus] = useState<StatusFilter>(() => initialStatus(initialProps));
    const initialStatusRef = React.useRef<StatusFilter>(initialStatus(initialProps));
    const firstFetchRef = React.useRef(true);

    const handleStatusChange = (v: StatusFilter) => {
        setStatus(v);
        // Shareable view: keep ?status= in the URL so filtered views link correctly.
        if (typeof window !== "undefined") {
            const url = new URL(window.location.href);
            url.searchParams.set("status", v);
            const nextUrl = url.toString();
            if (nextUrl !== window.location.href) {
                window.history.replaceState(null, "", nextUrl);
            }
        }
    };

    useEffect(() => {
        // SSR already rendered this status — don't refetch on mount.
        if (firstFetchRef.current) {
            firstFetchRef.current = false;
            if (status === initialStatusRef.current) return;
        }
        // A quick second switch must not let the slower, older response win.
        let cancelled = false;
        setLoading(true);
        pollsApi.leaderboard<LeaderboardData>(initialProps.poll.slug ?? '', status)
            .then((next) => {
                if (cancelled) return;
                setData(next);
                setLoading(false);
            })
            .catch((err) => {
                if (cancelled) return;
                notify.error(apiErrorMessage(err, 'تعذّر تحميل الترتيب'));
                setLoading(false);
            });
        return () => {
            cancelled = true;
        };
    }, [status]);

    const groups = publishedGroups(data);
    const successorIndex = buildSuccessorIndex(groups, data);
    const defaultGroup = groups.find((g) => g.isDefault) ?? groups[0];
    const defaultKey = defaultGroup ? groupKey(defaultGroup) : "ministers";

    const ago = timeAgo(data.generated_at);

    return (
        <MainLayout>
            <div dir="rtl">
                <PageHeader
                    breadcrumbs={[
                        { label: 'تير ليست الحكومة', href: '/tierlist' },
                        { label: 'الإحصائيات' },
                    ]}
                    title="الإحصائيات"
                    description={
                        ago ? (
                            <span title={data.generated_at ?? undefined}>
                                {ago} · حدّث الصفحة لأحدث النتائج
                            </span>
                        ) : undefined
                    }
                    actions={
                        <Button asChild variant="outline" size="sm" className="gap-2">
                            <Link href="/tierlist">
                                <Vote className="h-4 w-4" aria-hidden="true" />
                                صوّت الآن
                            </Link>
                        </Button>
                    }
                    divider
                />

                <PageBody className="space-y-6 pt-6">
                    <Alert>
                        <AlertCircleIcon className="h-5 w-5" />
                        <div>
                            <AlertTitle>تنويه</AlertTitle>
                            <AlertDescription>
                                هذه منصة تصويت جماهيرية ذات طابع مجتمعي، وغايتها إتاحة مساحة للتعبير والمشاركة في القضايا المطروحة. وما يُنشر من نتائج يعكس أصوات المشاركين وتوجهاتهم، ولا يمثل رأياً رسمياً، ولا يرتبط بأي جهة حكومية.
                            </AlertDescription>
                        </div>
                    </Alert>

                    {groups.length === 0 && (
                        <div className="text-center text-muted-foreground py-8">
                            لا توجد تصنيفات منشورة حالياً.
                        </div>
                    )}

                    {groups.length > 0 && data.history && (
                        <Tabs defaultValue={defaultKey} dir="rtl" className="w-full" aria-busy={loading}>
                            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between mb-6">
                                <TabsList className="flex h-auto w-full sm:w-auto flex-wrap justify-start gap-1">
                                    {groups.map((group) => (
                                        <TabsTrigger key={groupKey(group)} value={groupKey(group)}>
                                            {group.name}
                                        </TabsTrigger>
                                    ))}
                                </TabsList>
                                <StatusToggle value={status} onChange={handleStatusChange} />
                            </div>

                            {groups.map((group) => {
                                const rows = rowsFor(data, group);
                                return (
                                    <TabsContent key={groupKey(group)} value={groupKey(group)}>
                                        <TimeseriesChart
                                            history={data.history}
                                            candidates={rows}
                                            title={`تقدم ${group.name}`}
                                        />
                                        {rows.length >= 3 && (
                                            <Top3Podium rows={rows.slice(0, 3)} title={`أفضل 3 - ${group.name}`} />
                                        )}
                                        <LeaderboardTable
                                            rows={rows}
                                            title={`قائمة ${group.name}`}
                                            successorIndex={successorIndex}
                                        />
                                    </TabsContent>
                                );
                            })}
                        </Tabs>
                    )}

                    {defaultGroup && !data.history && (
                        <>
                            <div className="text-center text-destructive mb-4">بيانات التاريخ غير متوفرة</div>
                            <LeaderboardTable
                                rows={rowsFor(data, defaultGroup)}
                                title={`قائمة ${defaultGroup.name}`}
                                successorIndex={successorIndex}
                            />
                        </>
                    )}
                </PageBody>
            </div>
        </MainLayout>
    );
}
