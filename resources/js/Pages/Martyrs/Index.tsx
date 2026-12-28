import { lazy, Suspense, useMemo, useState } from 'react';
import { Plus } from 'lucide-react';
import { SectionHeading } from '@/Components/brand/SectionHeading';
import { GlowingVerse } from '@/Components/GlowingVerse';
import { SectionCredit } from '@/Components/SectionCredit';
import { PageBody, PageHeader, PageShell } from '@/Components/layout';
import { Button } from '@/Components/ui/button';
import { governorateOptions } from '@/Domain/geography/governorates';
import {
    DETERRENCE_ANNOUNCED,
    DETERRENCE_NAMES,
    LEADERS,
    martyrTitle,
    registerEntries,
    type AddedMartyr,
    type Martyr,
    type RegisterEntry,
} from '@/Domain/martyrs/martyrs';
import { DETERRENCE_SOURCE, MEMORIAL_SOURCE } from '@/Domain/martyrs/references';
import type { SuggestionTargetOption } from '@/Domain/suggestions/types';
import { useAutoOpenSuggestion } from '@/Domain/suggestions/useAutoOpenSuggestion';
import MainLayout from '@/Layouts/MainLayout';
import { FiguresSection } from './_components/FiguresSection';
import { Hall, HallBlock } from './_components/Hall';
import { LeaderPanel } from './_components/LeaderPanel';
import { MartyrDialog } from './_components/MartyrDialog';
import { NamesWall } from './_components/NamesWall';
import { RegisterCard } from './_components/RegisterCard';
import './martyrs.css';

const DirectorySuggestionDialog = lazy(() => import('@/Domain/suggestions/DirectorySuggestionDialog'));

const SECTIONS = [
    { id: 'leaders', label: 'ركن الشهداء' },
    { id: 'deterrence', label: 'ردع العدوان' },
    { id: 'faces', label: 'وجوه في ذاكرة الثورة' },
    { id: 'figures', label: 'الأرقام والمصادر' },
];

const asEntry = (martyr: Martyr): RegisterEntry => ({ ...martyr, title: martyrTitle(martyr) });

const asTarget = (martyr: Pick<RegisterEntry, 'slug' | 'name' | 'role'>): SuggestionTargetOption => ({
    id: martyr.slug,
    label: martyr.name,
    subtitle: martyr.role ?? undefined,
});

const noteLink = 'underline underline-offset-2 hover:text-foreground';

export default function MartyrsIndex({ added }: { added: AddedMartyr[] }) {
    const [opened, setOpened] = useState<RegisterEntry | null>(null);
    const [suggestionOpen, setSuggestionOpen] = useState(false);
    const [suggestionTarget, setSuggestionTarget] = useState<SuggestionTargetOption | null>(null);

    const register = useMemo(() => registerEntries(added), [added]);
    const targets = useMemo(() => [...LEADERS.map(asTarget), ...register.map(asTarget)], [register]);
    const suggest = (target: SuggestionTargetOption | null) => {
        setOpened(null);
        setSuggestionTarget(target);
        setSuggestionOpen(true);
    };
    useAutoOpenSuggestion((targetId) => suggest(targets.find((target) => target.id === targetId) ?? null));

    return (
        <MainLayout>
            <div dir="rtl" className="martyr-page w-full bg-background text-foreground">
                <PageHeader
                    title="شهداء الثورة السورية"
                    description="ممن قضوا في الثورة السورية منذ آذار 2011 حتى معركة ردع العدوان التي حررت البلاد."
                    actions={
                        <Button type="button" className="gap-1.5" onClick={() => suggest(null)}>
                            <Plus className="size-4" aria-hidden="true" />
                            إضافة شهيد أو طلب تصحيح
                        </Button>
                    }
                    footer={
                        <nav aria-label="أقسام الصفحة" className="flex flex-wrap gap-x-5 gap-y-1">
                            {SECTIONS.map((section) => (
                                <a key={section.id} href={`#${section.id}`} className="inline-flex min-h-8 items-center text-sm font-semibold underline-offset-4 hover:underline">
                                    {section.label}
                                </a>
                            ))}
                        </nav>
                    }
                />

                <div className="martyr-hall grid grid-cols-1 gap-5 md:gap-6">
                    <section aria-labelledby="leaders">
                        <PageShell className="grid gap-7">
                            <GlowingVerse
                                verse="وَلَا تَحْسَبَنَّ ٱلَّذِينَ قُتِلُوا۟ فِى سَبِيلِ ٱللَّهِ أَمْوَٰتًۢاۚ بَلْ أَحْيَآءٌ عِندَ رَبِّهِمْ يُرْزَقُونَ"
                                source="سورة آل عمران، الآية 169"
                                className="max-w-4xl"
                                verseClassName="text-2xl leading-loose md:text-4xl md:leading-loose"
                            />
                            <SectionHeading
                                id="leaders"
                                className="[&_h2]:scroll-mt-24"
                                description="قادة الثورة الشهداء بترتيب سنوات استشهادهم."
                            >
                                ركن الشهداء
                            </SectionHeading>
                        </PageShell>
                        <Hall
                            label="قادة الثورة الشهداء"
                            count={LEADERS.length}
                            pace={4500}
                            paused={opened !== null || suggestionOpen}
                        >
                            {LEADERS.map((martyr) => (
                                <HallBlock key={martyr.slug}>
                                    <LeaderPanel martyr={martyr} onOpen={() => setOpened(asEntry(martyr))} />
                                </HallBlock>
                            ))}
                        </Hall>
                    </section>

                    <section aria-labelledby="deterrence" className="grid grid-cols-1 gap-5">
                        <PageShell className="relative z-10">
                            <SectionHeading
                                id="deterrence"
                                className="[&_h2]:scroll-mt-24"
                                description={
                                    <>
                                        {DETERRENCE_NAMES.length} اسماً من أصل {DETERRENCE_ANNOUNCED} شهيداً أعلنتهم وزارة الدفاع (
                                        <a href={DETERRENCE_SOURCE.url} target="_blank" rel="noopener noreferrer" className={noteLink}>
                                            {DETERRENCE_SOURCE.name}
                                            <span className="sr-only"> (يُفتح في نافذة جديدة)</span>
                                        </a>
                                        )، وينقص القائمة اسمان. الأسماء المتشابهة قد تكون لأشخاص مختلفين، فأبقيناها كما وردت.
                                    </>
                                }
                            >
                                شهداء معركة ردع العدوان
                            </SectionHeading>
                        </PageShell>
                        <NamesWall />
                    </section>
                </div>

                <PageShell as="section" className="relative z-10 grid gap-5 pb-8 pt-5 md:pt-6">
                    <SectionHeading
                        id="faces"
                        className="[&_h2]:scroll-mt-24"
                        description="مدنيون وإعلاميون ومسعفون ومعتقلون قضوا تحت التعذيب. افتح الاسم لترى سيرته ومصادرها."
                    >
                        وجوه في ذاكرة الثورة
                    </SectionHeading>
                    <ul className="grid grid-cols-2 gap-3 sm:grid-cols-4 xl:grid-cols-7">
                        {register.map((entry) => (
                            <RegisterCard key={entry.slug} entry={entry} onOpen={() => setOpened(entry)} />
                        ))}
                    </ul>
                </PageShell>

                <PageBody className="grid gap-9 pt-4 pb-4">
                    <FiguresSection />
                    <div className="grid gap-4">
                        <p className="text-xs leading-relaxed text-muted-foreground">
                            جُمعت معظم الأسماء من{' '}
                            <a href={MEMORIAL_SOURCE.url} target="_blank" rel="noopener noreferrer" className={noteLink}>
                                {MEMORIAL_SOURCE.name}
                                <span className="sr-only"> (يُفتح في نافذة جديدة)</span>
                            </a>{' '}
                            وقورنت بمصادر أخرى مذكورة عند كل اسم، وحقوق الصور لأصحابها. إن وجدت خطأ، أو كنت من أسرة أحدهم وترغب في تعديل ما كُتب عنه أو إزالته، فأرسل{' '}
                            <button type="button" onClick={() => suggest(null)} className={noteLink}>
                                طلب تصحيح أو إزالة
                            </button>
                            .
                        </p>
                        <SectionCredit by="mohamadNour" />
                    </div>
                </PageBody>
            </div>

            <MartyrDialog entry={opened} onClose={() => setOpened(null)} onCorrect={(entry) => suggest(asTarget(entry))} />

            {suggestionOpen && (
                <Suspense fallback={null}>
                    <DirectorySuggestionDialog
                        module="martyrs"
                        open={suggestionOpen}
                        onOpenChange={setSuggestionOpen}
                        defaultKind={suggestionTarget ? 'edit' : 'add'}
                        fixedTarget={suggestionTarget}
                        targets={targets}
                        categories={governorateOptions().map(({ value, label }) => ({ id: value, label }))}
                    />
                </Suspense>
            )}
        </MainLayout>
    );
}
