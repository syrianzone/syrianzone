import { lazy, Suspense, useMemo, useState } from 'react';
import {
    ExternalLink,
    Gavel,
    MessageSquarePlus,
    Scale,
    ShieldAlert,
    Spade,
    User,
    Users,
} from 'lucide-react';
import MainLayout from '@/Layouts/MainLayout';
import { PageBody, PageHeader } from '@/Components/layout';
import { Card, CardContent } from '@/Components/ui/card';
import { Badge } from '@/Components/ui/badge';
import { Button } from '@/Components/ui/button';
import { TableCell, TableHead, TableRow } from '@/Components/ui/table';
import { DirectorySearch } from '@/Components/directory/DirectorySearch';
import DirectoryFilterChips from '@/Components/directory/DirectoryFilterChips';
import { ResponsiveTable } from '@/Components/directory/ResponsiveTable';
import { ProgressiveListFooter } from '@/Components/directory/ProgressiveListFooter';
import { JUSTICE_SECTION_OPTIONS } from '@/Domain/suggestions/justiceOptions';
import type { SuggestionKind, SuggestionTargetOption } from '@/Domain/suggestions/types';
import { useAutoOpenSuggestion } from '@/Domain/suggestions/useAutoOpenSuggestion';
import { formatArabicCount } from '@/Lib/arabicCount';
import { useProgressiveList } from '@/Lib/useProgressiveList';
import { useTabList } from '@/Lib/useTabList';
import { formatGregorianSyrianShort } from '@/Lib/syrian-date';
import { cn } from '@/Lib/utils';
import {
    PlayingCard,
    SUITS,
    type CardSuitId,
    type DeckCardItem,
    type DeckCardStatus,
} from './PlayingCard';
import { SectDetail } from './SectDetail';
import { DossierDialog, type DossierTarget } from './_components/DossierDialog';
import {
    VerdictBadge,
    VERDICT_CATEGORY_LABEL,
    type VerdictCategory,
    type VerdictPresence,
} from './_components/VerdictBadge';
import {
    buildJusticeSuggestionTargets,
    detaineeTargetId,
    HIERARCHY_ROOT_GROUP_TITLE,
    hierarchyTargetId,
    isJusticeSectionKey,
    sectionForTab,
    sectionForTargetId,
    verdictTargetId,
    type JusticeSectionKey,
} from './_lib/targets';
import rawData from '../../../data/justice.json';

const DirectorySuggestionDialog = lazy(
    () => import('@/Domain/suggestions/DirectorySuggestionDialog'),
);

type Rank = { ar: string; count: number };
type Individual = { name: string; role: string; sect?: string | null; photo: string | null };
type Member = { name: string; role?: string; sect?: string | null; photo?: string };
type Group = { title: string; members: Member[] };

type VerdictSource = { label: string; url: string };
type Verdict = {
    id: string;
    date: string;
    name: string;
    role: string;
    sect?: string | null;
    verdictLabel: string;
    verdictCategory: VerdictCategory;
    presence: VerdictPresence;
    court: string;
    summary: string;
    channel: string;
    matchedIndividuals?: string[];
    matchedHierarchy?: string[];
    sources: VerdictSource[];
};

type VerdictsMeta = {
    asOf: string;
    coverageStart: string;
    researchSource: string;
    researchUrl: string;
    officialSources: { name: string; url: string }[];
};

const data = rawData as {
    meta: {
        source: string;
        sourceHandle: string;
        sourceUrl: string;
        asOf: string;
        totalDetainees: number;
        rankedTotal: number;
    };
    ranks: Rank[];
    individuals: Individual[];
    hierarchy: { source: string; sourceUrl: string; root: Member; groups: Group[] };
    verdictsMeta: VerdictsMeta;
    verdicts: Verdict[];
};

const { meta, ranks, individuals, hierarchy, verdictsMeta, verdicts } = data;

const fmt = (n: number) => n.toLocaleString('en-US');

const verdictsUpdatedAr = formatGregorianSyrianShort(verdictsMeta.asOf);
const detaineesUpdatedAr = formatGregorianSyrianShort(meta.asOf);

// Explicit cross-matching between hierarchy names and MoI individuals (where titles/spellings differ).
const HIERARCHY_TO_INDIVIDUAL: Record<string, string> = {
    'محمد ابراهيم الشعار': 'محمد الشعار',
    'واصل خالد السمير العويد': 'واصل العويد',
};

const INDIVIDUAL_BY_NAME = new Map(individuals.map((p) => [p.name, p]));
const VERDICT_BY_ID = new Map(verdicts.map((v) => [v.id, v]));

// Map hierarchy member names and individual names to their judicial verdicts.
const VERDICT_BY_HIERARCHY = new Map<string, Verdict>();
const VERDICT_BY_INDIVIDUAL = new Map<string, Verdict>();

for (const v of verdicts) {
    for (const hName of v.matchedHierarchy ?? []) {
        VERDICT_BY_HIERARCHY.set(hName, v);
    }
    for (const iName of v.matchedIndividuals ?? []) {
        VERDICT_BY_INDIVIDUAL.set(iName, v);
    }
}

const STANDARD_RANKS = ['A', 'K', 'Q', 'J', '10', '9', '8', '7', '6', '5', '4', '3', '2'];

function cardRankForIndex(index: number): string {
    if (index < STANDARD_RANKS.length) {
        return STANDARD_RANKS[index];
    }
    return `#${index + 1}`;
}

function verdictStamp(v: Verdict): string {
    if (v.verdictCategory === 'death') {
        return v.presence === 'in_absentia' ? 'إعدام غيابي' : 'إعدام وجاهي';
    }
    if (v.verdictCategory === 'life') return 'السجن المؤبد';
    if (v.verdictCategory === 'trial') return 'قيد المحاكمة';
    return v.verdictLabel;
}

const GROUP_SUIT_ORDER: CardSuitId[] = ['spades', 'clubs', 'hearts', 'diamonds'];

const DECK_CARD_TARGET = new Map<
    string,
    { targetOption: SuggestionTargetOption; section: JusticeSectionKey }
>();

// Build the full playing-card deck from hierarchy + key convicted detainees not in hierarchy.
const DECK_CARDS: DeckCardItem[] = (() => {
    const cards: DeckCardItem[] = [];

    // 1. Ace of Spades: Bashar al-Assad (root)
    const rootVerdict = VERDICT_BY_HIERARCHY.get(hierarchy.root.name);
    cards.push({
        id: 'card-root',
        rank: 'A',
        suit: 'spades',
        name: hierarchy.root.name,
        role: hierarchy.root.role ?? '',
        sect: hierarchy.root.sect,
        photo: hierarchy.root.photo ?? null,
        status: rootVerdict ? rootVerdict.verdictCategory : 'wanted',
        stampText: rootVerdict ? verdictStamp(rootVerdict) : undefined,
        isAce: true,
        verdictId: rootVerdict?.id,
    });
    DECK_CARD_TARGET.set('card-root', {
        targetOption: {
            id: hierarchyTargetId(hierarchy.root.name),
            label: hierarchy.root.name,
            subtitle: `هيكلية النظام · ${HIERARCHY_ROOT_GROUP_TITLE}`,
        },
        section: 'hierarchy',
    });

    // 2. The 4 branches mapped to the 4 playing-card suits
    hierarchy.groups.forEach((group, groupIdx) => {
        const suit = GROUP_SUIT_ORDER[groupIdx] ?? 'spades';
        // Spades already has Bashar as Ace (index 0), so its members start at King (index 1).
        const startOffset = suit === 'spades' ? 1 : 0;

        group.members.forEach((member, mIdx) => {
            const rankIdx = startOffset + mIdx;
            const verdict = VERDICT_BY_HIERARCHY.get(member.name);
            const matchedIndName = HIERARCHY_TO_INDIVIDUAL[member.name] ?? member.name;
            const individual = INDIVIDUAL_BY_NAME.get(matchedIndName);

            let status: DeckCardStatus = 'wanted';
            let stampText: string | undefined;

            if (verdict) {
                status = verdict.verdictCategory;
                stampText = verdictStamp(verdict);
            } else if (individual) {
                status = 'detained';
                stampText = 'موقوف';
            }

            const cardId = `card-${suit}-${mIdx}`;
            cards.push({
                id: cardId,
                rank: cardRankForIndex(rankIdx),
                suit,
                name: member.name,
                role: member.role ?? individual?.role ?? '',
                sect: member.sect,
                photo: member.photo ?? individual?.photo ?? null,
                status,
                stampText,
                isAce: rankIdx === 0,
                verdictId: verdict?.id,
                detainedRole: individual?.role,
            });
            DECK_CARD_TARGET.set(cardId, {
                targetOption: {
                    id: hierarchyTargetId(member.name),
                    label: member.name,
                    subtitle: `هيكلية النظام · ${group.title}`,
                },
                section: 'hierarchy',
            });
        });
    });

    // 3. Add high-profile convicted detainees from individuals who aren't in the 90-person hierarchy
    const extraConvicted: { individualName: string; suit: CardSuitId }[] = [
        { individualName: 'عاطف نجيب', suit: 'spades' },
        { individualName: 'وسيم الأسد', suit: 'hearts' },
        { individualName: 'دعاس حسن علي', suit: 'spades' },
    ];

    extraConvicted.forEach((entry, idx) => {
        const ind = INDIVIDUAL_BY_NAME.get(entry.individualName);
        const verdict = VERDICT_BY_INDIVIDUAL.get(entry.individualName);
        if (!ind || !verdict) return;

        const suitCount = cards.filter((c) => c.suit === entry.suit).length;
        const cardId = `card-extra-${idx}`;
        cards.push({
            id: cardId,
            rank: cardRankForIndex(suitCount),
            suit: entry.suit,
            name: ind.name,
            role: ind.role,
            sect: ind.sect,
            photo: ind.photo,
            status: verdict.verdictCategory,
            stampText: verdictStamp(verdict),
            verdictId: verdict.id,
            detainedRole: ind.role,
        });
        DECK_CARD_TARGET.set(cardId, {
            targetOption: {
                id: verdict.id ? verdictTargetId(verdict.id) : detaineeTargetId(ind.name),
                label: ind.name,
                subtitle: verdict.id
                    ? `حكم قضائي · ${verdict.verdictLabel}`
                    : `قائمة الموقوفين · ${ind.role}`,
            },
            section: verdict.id ? 'verdict' : 'detainee',
        });
    });

    return cards;
})();

const STATUS_SORT_WEIGHT: Record<DeckCardStatus, number> = {
    death: 0,
    life: 1,
    trial: 2,
    prison: 3,
    detained: 4,
    wanted: 5,
};

type PageTab = 'deck' | 'verdicts' | 'detainees';

export default function JusticePage() {
    const [activeTab, setActiveTab] = useState<PageTab>('deck');
    const tabs = useTabList<PageTab>({
        ids: ['deck', 'verdicts', 'detainees'],
        active: activeTab,
        onChange: setActiveTab,
    });

    // Deck filters
    const [deckQuery, setDeckQuery] = useState('');
    const [deckSuit, setDeckSuit] = useState<string[]>([]);
    const [deckStatus, setDeckStatus] = useState<string[]>([]);
    const [deckSort, setDeckSort] = useState<'rank' | 'status'>('status');

    // Verdicts filters
    const [verdictQuery, setVerdictQuery] = useState('');
    const [verdictCat, setVerdictCat] = useState<string[]>([]);
    const [verdictPresence, setVerdictPresence] = useState<string[]>([]);

    // Detainees filters
    const [detaineeQuery, setDetaineeQuery] = useState('');

    // Shared Case Dossier Dialog
    const [dossier, setDossier] = useState<DossierTarget | null>(null);

    // Directory Suggestion Dialog
    const [suggestionMounted, setSuggestionMounted] = useState(false);
    const [suggestionOpen, setSuggestionOpen] = useState(false);
    const [suggestionTarget, setSuggestionTarget] = useState<SuggestionTargetOption | null>(null);
    const [suggestionKind, setSuggestionKind] = useState<SuggestionKind>('add');
    const [suggestionSection, setSuggestionSection] = useState<JusticeSectionKey>('hierarchy');
    const [suggestionReturnFocus, setSuggestionReturnFocus] = useState<HTMLElement | null>(null);

    const suggestionTargets = useMemo(
        () => buildJusticeSuggestionTargets({ verdicts, hierarchy, individuals }),
        [],
    );

    const openSuggestion = (
        target: SuggestionTargetOption | null,
        kind: SuggestionKind,
        section?: JusticeSectionKey,
        returnFocusEl?: HTMLElement | null,
    ) => {
        const opener =
            returnFocusEl !== undefined
                ? returnFocusEl
                : document.activeElement instanceof HTMLElement
                  ? document.activeElement
                  : null;
        setSuggestionReturnFocus(opener);
        setDossier(null);
        setSuggestionTarget(target);
        setSuggestionKind(target ? 'edit' : kind);
        setSuggestionSection(
            section ?? (target ? sectionForTargetId(target.id) : sectionForTab(activeTab)),
        );
        setSuggestionMounted(true);
        setSuggestionOpen(true);
    };

    useAutoOpenSuggestion((targetId, context) => {
        const match = targetId
            ? suggestionTargets.find((item) => item.id === targetId) ?? null
            : null;
        if (match) {
            openSuggestion(match, 'edit', sectionForTargetId(match.id), null);
        } else {
            const restoredKind = context.kind ?? 'add';
            const restoredSection = isJusticeSectionKey(context.category)
                ? context.category
                : targetId
                  ? sectionForTargetId(targetId)
                  : sectionForTab(activeTab);
            openSuggestion(null, restoredKind, restoredSection, null);
        }
    });

    // Summary counts
    const summary = useMemo(() => {
        const deathCount = verdicts.filter((v) => v.verdictCategory === 'death').length;
        const lifeCount = verdicts.filter((v) => v.verdictCategory === 'life').length;
        const prisonCount = verdicts.filter((v) => v.verdictCategory === 'prison').length;
        const trialCount = verdicts.filter((v) => v.verdictCategory === 'trial').length;
        const stampedDeckCount = DECK_CARDS.filter((c) => c.status !== 'wanted').length;
        return {
            totalVerdicts: verdicts.length - trialCount,
            deathCount,
            lifeCount,
            prisonCount,
            trialCount,
            stampedDeckCount,
        };
    }, []);

    // Filtered deck cards
    const filteredDeck = useMemo(() => {
        const q = deckQuery.trim();
        const suitFilter = deckSuit[0] as CardSuitId | undefined;
        const statusFilter = deckStatus[0];

        const list = DECK_CARDS.filter((card) => {
            if (suitFilter && card.suit !== suitFilter) return false;
            if (statusFilter === 'convicted') {
                if (!['death', 'life', 'prison'].includes(card.status)) return false;
            } else if (statusFilter && card.status !== statusFilter) {
                return false;
            }
            if (q && !card.name.includes(q) && !card.role.includes(q)) return false;
            return true;
        });

        if (deckSort === 'status') {
            return [...list].sort((a, b) => {
                const statusDiff = STATUS_SORT_WEIGHT[a.status] - STATUS_SORT_WEIGHT[b.status];
                if (statusDiff !== 0) return statusDiff;
                if (a.isAce && !b.isAce) return -1;
                if (!a.isAce && b.isAce) return 1;
                return 0;
            });
        }
        return list;
    }, [deckQuery, deckSuit, deckStatus, deckSort]);

    const deckList = useProgressiveList(filteredDeck, {
        initial: 25,
        step: 25,
        resetKey: `${deckQuery}|${deckSuit.join()}|${deckStatus.join()}|${deckSort}`,
    });

    // Filtered verdicts
    const filteredVerdicts = useMemo(() => {
        const q = verdictQuery.trim();
        const cat = verdictCat[0];
        const pres = verdictPresence[0];

        return verdicts.filter((v) => {
            if (cat && v.verdictCategory !== cat) return false;
            if (pres && v.presence !== pres) return false;
            if (
                q &&
                !v.name.includes(q) &&
                !v.role.includes(q) &&
                !v.summary.includes(q) &&
                !v.court.includes(q)
            ) {
                return false;
            }
            return true;
        });
    }, [verdictQuery, verdictCat, verdictPresence]);

    // Filtered detainees
    const filteredDetainees = useMemo(() => {
        const q = detaineeQuery.trim();
        if (!q) return individuals;
        return individuals.filter((p) => p.name.includes(q) || p.role.includes(q));
    }, [detaineeQuery]);

    const detaineeList = useProgressiveList(filteredDetainees, {
        initial: 18,
        step: 18,
        resetKey: detaineeQuery,
    });

    const openCardDossier = (card: DeckCardItem) => {
        const verdict = card.verdictId ? VERDICT_BY_ID.get(card.verdictId) : undefined;
        const matchedIndName = HIERARCHY_TO_INDIVIDUAL[card.name] ?? card.name;
        const detained = INDIVIDUAL_BY_NAME.get(matchedIndName);
        const mappedTarget = DECK_CARD_TARGET.get(card.id);
        const fallbackTarget: SuggestionTargetOption = {
            id: hierarchyTargetId(card.name),
            label: card.name,
            subtitle: `هيكلية النظام · ${SUITS[card.suit].branchTitle}`,
        };
        setDossier({
            name: card.name,
            role: card.role,
            sect: card.sect,
            photo: card.photo,
            card,
            verdict,
            detained,
            targetOption: mappedTarget?.targetOption ?? fallbackTarget,
            section: mappedTarget?.section ?? 'hierarchy',
        });
    };

    const openVerdictDossier = (verdict: Verdict) => {
        const matchedInd = verdict.matchedIndividuals?.[0]
            ? INDIVIDUAL_BY_NAME.get(verdict.matchedIndividuals[0])
            : undefined;
        const matchedCard = DECK_CARDS.find((c) => c.verdictId === verdict.id);
        setDossier({
            name: verdict.name,
            role: verdict.role,
            sect: verdict.sect,
            photo: matchedCard?.photo ?? matchedInd?.photo ?? null,
            card: matchedCard,
            verdict,
            detained: matchedInd,
            targetOption: {
                id: verdictTargetId(verdict.id),
                label: verdict.name,
                subtitle: `حكم قضائي · ${verdict.verdictLabel}`,
            },
            section: 'verdict',
        });
    };

    const openDetaineeDossier = (person: Individual) => {
        const verdict = VERDICT_BY_INDIVIDUAL.get(person.name);
        const matchedCard = DECK_CARDS.find(
            (c) => c.name === person.name || HIERARCHY_TO_INDIVIDUAL[c.name] === person.name,
        );
        setDossier({
            name: person.name,
            role: person.role,
            sect: person.sect,
            photo: person.photo,
            card: matchedCard,
            verdict,
            detained: person,
            targetOption: {
                id: detaineeTargetId(person.name),
                label: person.name,
                subtitle: `قائمة الموقوفين · ${person.role}`,
            },
            section: 'detainee',
        });
    };

    return (
        <MainLayout>
            <PageHeader
                title="العدالة الانتقالية"
                description="مرصد لملاحقة رموز النظام البائد: مجموعة أوراق الهيكلية، سجل الأحكام القضائية الموثّقة، وإحصاءات الموقوفين لدى وزارة الداخلية."
                divider
                actions={
                    <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground tabular-nums">
                        <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            className="h-9 gap-1.5 bg-card shadow-none"
                            onClick={() => openSuggestion(null, 'add')}
                        >
                            <MessageSquarePlus className="h-4 w-4" aria-hidden="true" />
                            <span>اقتراح إضافة أو بلاغ خطأ</span>
                        </Button>
                        <Badge variant="outline" className="font-medium">
                            الأحكام حتى {verdictsUpdatedAr}
                        </Badge>
                        <a
                            href={verdictsMeta.researchUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 rounded-full border border-border bg-card px-2.5 py-1 font-medium text-foreground transition-colors hover:border-primary/50 hover:text-primary"
                        >
                            <span>رصد الأحكام: {verdictsMeta.researchSource} (jard.chat)</span>
                            <ExternalLink className="h-3 w-3" aria-hidden="true" />
                        </a>
                    </div>
                }
            />

            <PageBody className="pt-6 space-y-8">
                {/* Top KPI Strip */}
                <section aria-label="ملخص أرقام العدالة الانتقالية">
                    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                        <Card>
                            <CardContent className="p-4">
                                <div className="flex items-center justify-between text-xs font-medium text-muted-foreground">
                                    <span>الأحكام القضائية</span>
                                    <Gavel className="h-4 w-4 text-primary" aria-hidden="true" />
                                </div>
                                <div className="mt-2 flex items-baseline gap-2">
                                    <span className="text-2xl font-extrabold text-foreground tabular-nums sm:text-3xl">
                                        {fmt(summary.totalVerdicts)}
                                    </span>
                                    <span className="text-xs text-muted-foreground">
                                        + {fmt(summary.trialCount)} قيد المحاكمة
                                    </span>
                                </div>
                                <div className="mt-2 flex flex-wrap gap-1.5 text-xs tabular-nums">
                                    <span className="rounded-md bg-destructive/10 px-1.5 py-0.5 font-semibold text-destructive">
                                        إعدام {fmt(summary.deathCount)}
                                    </span>
                                    <span className="rounded-md bg-primary/10 px-1.5 py-0.5 font-semibold text-primary">
                                        مؤبد {fmt(summary.lifeCount)}
                                    </span>
                                    <span className="rounded-md bg-muted px-1.5 py-0.5 font-medium text-muted-foreground">
                                        سجن {fmt(summary.prisonCount)}
                                    </span>
                                </div>
                            </CardContent>
                        </Card>

                        <Card>
                            <CardContent className="p-4">
                                <div className="flex items-center justify-between text-xs font-medium text-muted-foreground">
                                    <span>إجمالي الموقوفين</span>
                                    <ShieldAlert className="h-4 w-4 text-primary" aria-hidden="true" />
                                </div>
                                <div className="mt-2 text-2xl font-extrabold text-primary tabular-nums sm:text-3xl">
                                    {fmt(meta.totalDetainees)}
                                </div>
                                <p className="mt-1.5 text-xs text-muted-foreground tabular-nums">
                                    منهم {fmt(meta.rankedTotal)} من أصحاب الرتب العسكرية
                                </p>
                            </CardContent>
                        </Card>

                        <Card>
                            <CardContent className="p-4">
                                <div className="flex items-center justify-between text-xs font-medium text-muted-foreground">
                                    <span>مجموعة الأوراق</span>
                                    <Spade className="h-4 w-4 text-foreground" aria-hidden="true" />
                                </div>
                                <div className="mt-2 flex items-baseline gap-2">
                                    <span className="text-2xl font-extrabold text-foreground tabular-nums sm:text-3xl">
                                        {fmt(DECK_CARDS.length)}
                                    </span>
                                    <span className="text-xs text-muted-foreground">بطاقة في 4 فئات</span>
                                </div>
                                <p className="mt-1.5 text-xs text-muted-foreground tabular-nums">
                                    {formatArabicCount(summary.stampedDeckCount, { one: 'بطاقة واحدة عليها', two: 'بطاقتان عليهما', few: 'بطاقات عليها', many: 'بطاقة عليها' })} حكم أو توقيف
                                </p>
                            </CardContent>
                        </Card>

                        <Card>
                            <CardContent className="p-4">
                                <div className="flex items-center justify-between text-xs font-medium text-muted-foreground">
                                    <span>أبرز الموقوفين</span>
                                    <Users className="h-4 w-4 text-primary" aria-hidden="true" />
                                </div>
                                <div className="mt-2 text-2xl font-extrabold text-foreground tabular-nums sm:text-3xl">
                                    {fmt(individuals.length)}
                                </div>
                                <p className="mt-1.5 text-xs text-muted-foreground">
                                    بيانات وزارة الداخلية ({detaineesUpdatedAr})
                                </p>
                            </CardContent>
                        </Card>
                    </div>
                </section>

                {/* Primary 3-Tab Navigation */}
                <div>
                    <div
                        {...tabs.tabListProps}
                        aria-label="أقسام العدالة الانتقالية"
                        className="grid grid-cols-3 border-b border-border sm:flex sm:items-center sm:gap-6"
                    >
                        {(
                            [
                                { id: 'deck', label: 'مجموعة الأوراق', shortLabel: 'الأوراق', count: DECK_CARDS.length },
                                { id: 'verdicts', label: 'سجل الأحكام والمحاكمات', shortLabel: 'الأحكام', count: verdicts.length },
                                { id: 'detainees', label: 'الموقوفون والرتب', shortLabel: 'الموقوفون', count: individuals.length },
                            ] as const
                        ).map((item) => {
                            const selected = activeTab === item.id;
                            return (
                                <button
                                    key={item.id}
                                    type="button"
                                    {...tabs.tabProps(item.id)}
                                    className={cn(
                                        'relative inline-flex items-center justify-center gap-1.5 pb-3 sm:gap-2 text-sm font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                                        selected
                                            ? 'text-foreground'
                                            : 'text-muted-foreground hover:text-foreground',
                                    )}
                                >
                                    <span className="sm:hidden">{item.shortLabel}</span>
                                    <span className="max-sm:hidden">{item.label}</span>
                                    <span
                                        className={cn(
                                            'rounded-full px-2 py-0.5 text-xs tabular-nums',
                                            selected
                                                ? 'bg-primary/15 text-primary'
                                                : 'bg-muted text-muted-foreground',
                                        )}
                                    >
                                        {fmt(item.count)}
                                    </span>
                                    {selected && (
                                        <span
                                            aria-hidden="true"
                                            className="absolute inset-x-0 -bottom-px h-0.5 bg-primary"
                                        />
                                    )}
                                </button>
                            );
                        })}
                    </div>

                    {/* TAB 1: PLAYING CARD DECK */}
                    {activeTab === 'deck' && (
                        <div {...tabs.panelProps('deck')} className="pt-6 space-y-6">
                            {/* Suit legend & filter bar */}
                            <div className="space-y-3">
                                <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
                                    <DirectoryFilterChips
                                        label="تصفية حسب الفئة (الورقة)"
                                        allLabel="كل الفئات"
                                        value={deckSuit}
                                        onChange={setDeckSuit}
                                        scrollable
                                        options={GROUP_SUIT_ORDER.map((id) => ({
                                            value: id,
                                            label: `${SUITS[id].glyph} ${SUITS[id].branchTitle}`,
                                        }))}
                                    />
                                    <DirectorySearch
                                        value={deckQuery}
                                        onChange={setDeckQuery}
                                        placeholder="ابحث بالاسم أو المنصب..."
                                        ariaLabel="بحث في مجموعة الأوراق"
                                        className="md:w-72 md:shrink-0"
                                    />
                                </div>

                                <div className="flex flex-wrap items-center justify-between gap-3">
                                    <DirectoryFilterChips
                                        label="تصفية حسب الوضع القانوني"
                                        allLabel="كل الحالات"
                                        value={deckStatus}
                                        onChange={setDeckStatus}
                                        options={[
                                            { value: 'convicted', label: 'محكوم' },
                                            { value: 'trial', label: 'قيد المحاكمة' },
                                            { value: 'detained', label: 'موقوف' },
                                            { value: 'wanted', label: 'غير موقوف' },
                                        ]}
                                    />

                                    <div className="flex items-center gap-2 text-xs text-muted-foreground">
                                        <span className="tabular-nums">
                                            عرض {formatArabicCount(filteredDeck.length, { one: 'بطاقة واحدة', two: 'بطاقتين', few: 'بطاقات', many: 'بطاقة' })}
                                        </span>
                                        <span aria-hidden="true">·</span>
                                        <button
                                            type="button"
                                            onClick={() =>
                                                setDeckSort((prev) => (prev === 'status' ? 'rank' : 'status'))
                                            }
                                            className="min-h-6 font-semibold text-foreground underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded"
                                        >
                                            الترتيب: {deckSort === 'status' ? 'المحكومون والموقوفون أولاً' : 'حسب الفئة والرتبة'}
                                        </button>
                                    </div>
                                </div>
                            </div>

                            {/* Playing Cards Grid */}
                            {deckList.visibleItems.length === 0 ? (
                                <div className="rounded-xl bg-muted/35 py-12 text-center text-sm text-muted-foreground">
                                    لا توجد بطاقات مطابقة لمعايير البحث الحالية.
                                </div>
                            ) : (
                                <>
                                    <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
                                        {deckList.visibleItems.map((card) => (
                                            <PlayingCard
                                                key={card.id}
                                                card={card}
                                                onSelect={openCardDossier}
                                            />
                                        ))}
                                    </div>
                                    <ProgressiveListFooter
                                        hasMore={deckList.hasMore}
                                        remaining={deckList.remaining}
                                        onShowMore={deckList.showMore}
                                        sentinelRef={deckList.sentinelRef}
                                    />
                                </>
                            )}
                        </div>
                    )}

                    {/* TAB 2: VERDICTS & PUBLIC TRIALS */}
                    {activeTab === 'verdicts' && (
                        <div {...tabs.panelProps('verdicts')} className="pt-6 space-y-5">
                            <div className="space-y-3">
                                <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
                                    <DirectoryFilterChips
                                        label="تصفية حسب نوع الحكم"
                                        allLabel="كل الأحكام"
                                        value={verdictCat}
                                        onChange={setVerdictCat}
                                        options={[
                                            { value: 'death', label: VERDICT_CATEGORY_LABEL.death },
                                            { value: 'life', label: VERDICT_CATEGORY_LABEL.life },
                                            { value: 'prison', label: VERDICT_CATEGORY_LABEL.prison },
                                            { value: 'trial', label: VERDICT_CATEGORY_LABEL.trial },
                                        ]}
                                    />
                                    <DirectorySearch
                                        value={verdictQuery}
                                        onChange={setVerdictQuery}
                                        placeholder="ابحث بالاسم، التهمة، أو المحكمة..."
                                        ariaLabel="بحث في سجل الأحكام"
                                        className="md:w-72 md:shrink-0"
                                    />
                                </div>

                                <div className="flex flex-wrap items-center justify-between gap-3">
                                    <DirectoryFilterChips
                                        label="تصفية حسب حضور المتهم"
                                        allLabel="وجاهي وغيابي"
                                        value={verdictPresence}
                                        onChange={setVerdictPresence}
                                        options={[
                                            { value: 'in_person', label: 'وجاهي' },
                                            { value: 'in_absentia', label: 'غيابي' },
                                            { value: 'public_trial', label: 'جلسة علنية' },
                                        ]}
                                    />
                                    <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground tabular-nums">
                                        <span>{formatArabicCount(filteredVerdicts.length, { one: 'سجل قضائي موثّق', two: 'سجلان قضائيان موثّقان', few: 'سجلات قضائية موثّقة', many: 'سجلاً قضائياً موثّقاً', hundred: 'سجل قضائي موثّق' })}</span>
                                        <span aria-hidden="true">·</span>
                                        <a
                                            href={verdictsMeta.researchUrl}
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            className="inline-flex items-center gap-1 font-medium text-primary hover:underline"
                                        >
                                            <span>المصدر البحثي: {verdictsMeta.researchSource} (jard.chat)</span>
                                            <ExternalLink className="h-3 w-3" aria-hidden="true" />
                                        </a>
                                    </div>
                                </div>
                            </div>

                            {filteredVerdicts.length === 0 ? (
                                <div className="rounded-xl bg-muted/35 py-12 text-center text-sm text-muted-foreground">
                                    لا توجد أحكام مطابقة لعبارة البحث.
                                </div>
                            ) : (
                                <ResponsiveTable
                                    items={filteredVerdicts}
                                    getKey={(v) => v.id}
                                    mobileLabel="سجل الأحكام القضائية"
                                    desktopHeader={
                                        <TableRow>
                                            <TableHead className="w-32 text-start">التاريخ</TableHead>
                                            <TableHead className="text-start">الاسم والصفة السابقة</TableHead>
                                            <TableHead className="w-52 text-start">منطوق الحكم</TableHead>
                                            <TableHead className="w-52 text-start">المحكمة</TableHead>
                                            <TableHead className="w-36 text-end">التفاصيل</TableHead>
                                        </TableRow>
                                    }
                                    renderDesktopRow={(v) => {
                                        const matchedCard = DECK_CARDS.find((c) => c.verdictId === v.id);
                                        return (
                                            <TableRow key={v.id} className="hover:bg-muted/40">
                                                <TableCell className="align-top text-xs text-muted-foreground tabular-nums whitespace-nowrap">
                                                    {formatGregorianSyrianShort(v.date)}
                                                </TableCell>
                                                <TableCell className="align-top">
                                                    <div className="flex items-start gap-3">
                                                        {matchedCard?.photo ? (
                                                            <img
                                                                src={matchedCard.photo}
                                                                alt=""
                                                                loading="lazy"
                                                                className="h-10 w-10 shrink-0 rounded-lg border border-border object-cover bg-muted"
                                                            />
                                                        ) : (
                                                            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-border bg-muted text-muted-foreground">
                                                                <Scale className="h-4 w-4" aria-hidden="true" />
                                                            </div>
                                                        )}
                                                        <div className="min-w-0">
                                                            <div className="flex flex-wrap items-center gap-2">
                                                                <span className="font-bold text-foreground">
                                                                    {v.name}
                                                                </span>
                                                                {matchedCard && (
                                                                    <span
                                                                        dir="ltr"
                                                                        className={cn(
                                                                            'rounded border border-border bg-muted/60 px-1.5 py-0.5 text-xs font-bold',
                                                                            SUITS[matchedCard.suit].isRed
                                                                                ? 'text-destructive'
                                                                                : 'text-foreground',
                                                                        )}
                                                                    >
                                                                        {matchedCard.rank}
                                                                        {SUITS[matchedCard.suit].glyph}
                                                                    </span>
                                                                )}
                                                            </div>
                                                            <p className="mt-0.5 text-xs text-muted-foreground leading-relaxed">
                                                                {v.role}
                                                            </p>
                                                            <SectDetail sect={v.sect} />
                                                            <p className="mt-1 line-clamp-2 text-xs text-foreground/85 leading-relaxed">
                                                                {v.summary}
                                                            </p>
                                                        </div>
                                                    </div>
                                                </TableCell>
                                                <TableCell className="align-top">
                                                    <VerdictBadge
                                                        category={v.verdictCategory}
                                                        label={v.verdictLabel}
                                                        presence={v.presence}
                                                    />
                                                </TableCell>
                                                <TableCell className="align-top text-xs text-muted-foreground">
                                                    <div>{v.court}</div>
                                                    <div className="mt-1 text-xs text-muted-foreground/80">
                                                        {v.channel}
                                                    </div>
                                                </TableCell>
                                                <TableCell className="align-top text-end">
                                                    <Button
                                                        type="button"
                                                        variant="outline"
                                                        size="sm"
                                                        onClick={() => openVerdictDossier(v)}
                                                    >
                                                        عرض الملف
                                                    </Button>
                                                </TableCell>
                                            </TableRow>
                                        );
                                    }}
                                    renderMobileItem={(v) => (
                                        <div className="space-y-2.5">
                                            <div className="flex items-start justify-between gap-2">
                                                <div className="min-w-0">
                                                    <div className="font-bold text-foreground leading-snug">
                                                        {v.name}
                                                    </div>
                                                    <div className="mt-0.5 text-xs text-muted-foreground">
                                                        {formatGregorianSyrianShort(v.date)} · {v.court}
                                                    </div>
                                                    <SectDetail sect={v.sect} />
                                                </div>
                                            </div>
                                            <VerdictBadge
                                                category={v.verdictCategory}
                                                label={v.verdictLabel}
                                                presence={v.presence}
                                            />
                                            <p className="text-xs text-muted-foreground leading-relaxed">
                                                {v.summary}
                                            </p>
                                            <div className="flex items-center justify-between pt-1">
                                                <span className="text-xs text-muted-foreground">
                                                    {v.channel}
                                                </span>
                                                <Button
                                                    type="button"
                                                    variant="outline"
                                                    size="sm"
                                                    onClick={() => openVerdictDossier(v)}
                                                >
                                                    عرض الملف والمصدر
                                                </Button>
                                            </div>
                                        </div>
                                    )}
                                />
                            )}
                        </div>
                    )}

                    {/* TAB 3: DETAINEES & MILITARY RANKS */}
                    {activeTab === 'detainees' && (
                        <div {...tabs.panelProps('detainees')} className="pt-6 space-y-6">
                            <Card className="overflow-hidden">
                                <CardContent className="p-5 md:p-6">
                                    <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between mb-5">
                                        <div>
                                            <h2 className="text-base font-bold text-foreground">
                                                أصحاب الرتب العسكرية من الموقوفين
                                            </h2>
                                            <p className="text-xs text-muted-foreground mt-0.5">
                                                إجمالي {fmt(meta.totalDetainees)} موقوفاً بينهم {fmt(meta.rankedTotal)} من أصحاب الرتب — {meta.source} ({detaineesUpdatedAr})
                                            </p>
                                        </div>
                                    </div>
                                    <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 md:grid-cols-5">
                                        {ranks.map((rank) => (
                                            <div
                                                key={rank.ar}
                                                className="rounded-xl bg-muted/35 p-3 text-center"
                                            >
                                                <div className="text-xl font-extrabold text-foreground tabular-nums">
                                                    {fmt(rank.count)}
                                                </div>
                                                <div className="mt-0.5 text-xs text-muted-foreground">
                                                    {rank.ar}
                                                </div>
                                            </div>
                                        ))}
                                    </div>
                                </CardContent>
                            </Card>

                            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                                <div>
                                    <h2 className="text-base font-bold text-foreground">
                                        أبرز الموقوفين المعلَن عنهم
                                    </h2>
                                    <p className="text-xs text-muted-foreground tabular-nums">
                                        {fmt(filteredDetainees.length)} من أصل {fmt(individuals.length)} اسماً
                                    </p>
                                </div>
                                <DirectorySearch
                                    value={detaineeQuery}
                                    onChange={setDetaineeQuery}
                                    placeholder="ابحث عن اسم أو منصب..."
                                    ariaLabel="بحث في أبرز الموقوفين"
                                    className="sm:w-72"
                                />
                            </div>

                            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                                {detaineeList.visibleItems.map((person) => {
                                    const verdict = VERDICT_BY_INDIVIDUAL.get(person.name);
                                    return (
                                        <button
                                            key={person.name}
                                            type="button"
                                            onClick={() => openDetaineeDossier(person)}
                                            className="flex items-start gap-4 rounded-xl border border-border bg-card p-4 text-start shadow-xs transition-colors hover:border-foreground/30 hover:bg-muted/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                                        >
                                            {person.photo ? (
                                                <img
                                                    src={person.photo}
                                                    alt=""
                                                    loading="lazy"
                                                    className="h-18 w-18 shrink-0 rounded-xl bg-muted object-cover"
                                                />
                                            ) : (
                                                <div className="flex h-18 w-18 shrink-0 items-center justify-center rounded-xl bg-muted text-muted-foreground">
                                                    <User className="h-7 w-7" aria-hidden="true" />
                                                </div>
                                            )}
                                            <div className="min-w-0 flex-1">
                                                <div className="font-bold text-foreground leading-snug">
                                                    {person.name}
                                                </div>
                                                <p className="mt-1 line-clamp-2 text-xs text-muted-foreground leading-relaxed">
                                                    {person.role}
                                                </p>
                                                <SectDetail sect={person.sect} />
                                                {verdict && (
                                                    <div className="mt-2">
                                                        <VerdictBadge
                                                            category={verdict.verdictCategory}
                                                            label={verdict.verdictLabel}
                                                            presence={verdict.presence}
                                                        />
                                                    </div>
                                                )}
                                            </div>
                                        </button>
                                    );
                                })}
                            </div>

                            <ProgressiveListFooter
                                hasMore={detaineeList.hasMore}
                                remaining={detaineeList.remaining}
                                onShowMore={detaineeList.showMore}
                                sentinelRef={detaineeList.sentinelRef}
                            />
                        </div>
                    )}
                </div>

                {/* Sources & Methodology Footer */}
                <section aria-labelledby="sources-heading" className="border-t border-border pt-6 space-y-3">
                    <h2 id="sources-heading" className="text-sm font-bold text-foreground">
                        المصادر ومنهجية التوثيق
                    </h2>
                    <p className="text-xs text-muted-foreground leading-relaxed">
                        تستند بيانات هذه الصفحة إلى المنشورات الرسمية المباشرة لكل من وزارة الداخلية السورية (بيانات التوقيف حتى {detaineesUpdatedAr})، ووزارة العدل السورية، والهيئة الوطنية للعدالة الانتقالية، ووكالة سانا (سجل الأحكام حتى {verdictsUpdatedAr})، بالاعتماد على دراسة ورصد{' '}
                        <a
                            href={verdictsMeta.researchUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="font-semibold text-primary hover:underline"
                        >
                            {verdictsMeta.researchSource} (jard.chat)
                        </a>{' '}
                        لتتبع الأحكام القضائية. يفرّق السجل بين <strong className="text-foreground">الحكم الوجاهي</strong> (بحضور المتهم الموقوف) و<strong className="text-foreground">الحكم الغيابي</strong> (بحق الفارين) و<strong className="text-foreground">المحاكمة الجارية</strong>.
                    </p>
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs">
                        <a
                            href={verdictsMeta.researchUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 font-semibold text-primary hover:underline"
                        >
                            <span>سجل الأحكام في {verdictsMeta.researchSource} (jard.chat)</span>
                            <ExternalLink className="h-3 w-3" aria-hidden="true" />
                        </a>
                        {verdictsMeta.officialSources.map((src) => (
                            <a
                                key={src.url}
                                href={src.url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 font-medium text-muted-foreground hover:text-foreground hover:underline"
                            >
                                <span>{src.name}</span>
                                <ExternalLink className="h-3 w-3" aria-hidden="true" />
                            </a>
                        ))}
                    </div>
                    <p className="text-xs text-muted-foreground leading-relaxed">
                        هل لاحظت خطأً في الأسماء أو المناصب أو الأحكام، أو لديك تحديث موثّق تود إضافته؟ يمكنك{' '}
                        <button
                            type="button"
                            onClick={() => openSuggestion(null, 'edit', 'general')}
                            className="font-semibold text-primary underline underline-offset-4 hover:text-primary/80"
                        >
                            إرسال اقتراح أو بلاغ خطأ
                        </button>{' '}
                        ليراجعه فريق التحرير.
                    </p>
                </section>
            </PageBody>

            <DossierDialog
                dossier={dossier}
                onClose={() => setDossier(null)}
                onSuggest={(target, opener) =>
                    openSuggestion(target.targetOption, 'edit', target.section, opener)
                }
                detaineesSource={meta.source}
                detaineesUpdatedAr={detaineesUpdatedAr}
                researchSource={verdictsMeta.researchSource}
                researchUrl={verdictsMeta.researchUrl}
            />

            {suggestionMounted && (
                <Suspense fallback={null}>
                    <DirectorySuggestionDialog
                        module="justice"
                        open={suggestionOpen}
                        onOpenChange={setSuggestionOpen}
                        defaultKind={suggestionKind}
                        fixedTarget={suggestionTarget}
                        targets={suggestionTargets}
                        categories={JUSTICE_SECTION_OPTIONS}
                        defaultCategoryId={suggestionSection}
                        returnFocusTo={suggestionReturnFocus}
                    />
                </Suspense>
            )}
        </MainLayout>
    );
}
