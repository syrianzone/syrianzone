import { useCallback } from 'react';
import { Head } from '@inertiajs/react';
import { SectionHeading } from '@/Components/brand/SectionHeading';
import { SectionCredit } from '@/Components/SectionCredit';
import { PageShell } from '@/Components/layout';
import { HOURS_URL, LAND_URL } from '@/Domain/liberation/clock';
import MainLayout from '@/Layouts/MainLayout';
import { Chapters } from './_components/Chapters';
import { Figures } from './_components/Figures';
import { Record } from './_components/Record';
import { Stage } from './_components/Stage';
import { usePlayer } from './_lib/usePlayer';
import './liberation.css';

/** `/liberation`: the battle that freed Syria and the way to one map, told on the land itself (docs/modules/liberation.md). */
export default function LiberationIndex() {
    const film = usePlayer();
    const { player, status } = film;
    const ready = status.phase !== 'loading' && status.phase !== 'failed';
    const openChapter = useCallback((index: number) => {
        player?.openChapter(index);
        window.scrollTo({ top: 0, behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    }, [player]);

    return (
        <MainLayout>
            <Head>
                <link rel="preload" href={LAND_URL} as="fetch" crossOrigin="anonymous" />
                <link rel="preload" href={HOURS_URL} as="fetch" crossOrigin="anonymous" />
            </Head>
            <div dir="rtl" className="w-full bg-background text-foreground">
                <Stage {...film} />
                <PageShell className="grid gap-12 pb-4 pt-12">
                    <section aria-labelledby="chapters" className="grid gap-5">
                        <SectionHeading id="chapters">فصول الحكاية</SectionHeading>
                        <Chapters player={player} ready={ready} onOpen={openChapter} />
                    </section>

                    <section aria-labelledby="figures" className="grid gap-5">
                        <SectionHeading id="figures">المعركة بالأرقام</SectionHeading>
                        <Figures />
                    </section>

                    <div className="grid gap-4">
                        <Record />
                        <SectionCredit by="mohamadNour" />
                    </div>
                </PageShell>
            </div>
        </MainLayout>
    );
}
