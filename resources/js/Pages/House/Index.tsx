import React, { useEffect, useMemo, useState } from 'react';
import MainLayout from '@/Layouts/MainLayout';
import { PageBody } from '@/Components/layout';
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from '@/Components/ui/accordion';
import { AssemblyExplorer } from './AssemblyExplorer';
import Hero2026 from './Hero2026';
import { OMran_SOURCE_URL } from './members2026';
import { NamesByGovernorate } from './NamesByGovernorate';
import { buildRoster, type HouseMember } from './roster';

// The historical archive (with its charting library) only renders once the
// visitor opens it, and never on the server (it starts closed), so it loads on
// demand instead of with the page.
const HouseClient = React.lazy(() => import('./HouseClient'));

interface Props {
    members2026?: HouseMember[];
}

export default function HousePage({ members2026 }: Props) {
    const [archiveOpen, setArchiveOpen] = useState(false);
    // A shared link to #historical-archive opens the section.
    useEffect(() => {
        const sync = () => {
            if (window.location.hash === '#historical-archive') setArchiveOpen(true);
        };
        sync();
        window.addEventListener('hashchange', sync);
        return () => window.removeEventListener('hashchange', sync);
    }, []);

    const members = useMemo(() => buildRoster(members2026), [members2026]);
    const female = members.filter((m) => (m.status || 'active') === 'active' && m.gender === 'F').length;
    const male = members.filter((m) => (m.status || 'active') === 'active' && m.gender !== 'F').length;

    return (
        <MainLayout>
            <div className="min-h-dvh bg-background">
                <Hero2026 total={members.length} female={female} male={male} />
                <PageBody className="space-y-3">
                    <AssemblyExplorer members={members} />

                    <NamesByGovernorate members={members} />

                    <div id="historical-archive" className="scroll-mt-24">
                        <Accordion type="single" value={archiveOpen ? 'archive' : ''} onValueChange={(v) => setArchiveOpen(v === 'archive')}>
                            <AccordionItem value="archive">
                                <AccordionTrigger>البيانات التاريخية (الهيئات الناخبة / المرشحون / الفائزون / الثلث الرئاسي)</AccordionTrigger>
                                <AccordionContent>
                                    {archiveOpen ? (
                                        <React.Suspense
                                            fallback={<p role="status" className="text-sm text-muted-foreground">جاري التحميل...</p>}
                                        >
                                            <HouseClient initialData={[]} initialHeaders={[]} initialMode="voters" />
                                        </React.Suspense>
                                    ) : (
                                        <p className="text-sm text-muted-foreground">افتح هذا القسم لتحميل البيانات التاريخية عند الطلب فقط.</p>
                                    )}
                                </AccordionContent>
                            </AccordionItem>
                        </Accordion>
                    </div>

                    <p className="pt-1 text-xs leading-relaxed text-muted-foreground">
                        المصدر:{' '}
                        <a href={OMran_SOURCE_URL} target="_blank" rel="noopener noreferrer" className="font-semibold text-primary underline">
                            مركز عمران: المخطط التفاعلي لمجلس الشعب السوري 2026
                        </a>
                    </p>
                </PageBody>
            </div>
        </MainLayout>
    );
}
