import { useCallback, useEffect, useState, type CSSProperties } from 'react';
import { SectionCredit } from '@/Components/SectionCredit';
import { eras, pieceById, pieces, posterUrl, wallUrl, type Piece } from '@/Domain/museum/collection';
import MainLayout from '@/Layouts/MainLayout';
import { EraRoom } from './_components/EraRoom';
import { PieceView } from './_components/PieceView';
import { TimeLine } from './_components/TimeLine';
import { Walk } from './_components/Walk';
import './museum.css';

const LOOKS = {
    '--plaster': `url("${wallUrl}")`,
    '--front-light': `url("${posterUrl('light')}")`,
    '--front-dark': `url("${posterUrl('dark')}")`,
    '--front-light-tall': `url("${posterUrl('light', true)}")`,
    '--front-dark-tall': `url("${posterUrl('dark', true)}")`,
} as CSSProperties;

/** `/museum`: a walk through eleven halls, then the same pieces along one time line (docs/modules/museum.md). */
export default function MuseumIndex() {
    const [piece, setPiece] = useState<Piece | null>(null);

    useEffect(() => setPiece(pieceById(window.location.hash.slice(1))), []);

    const show = useCallback((next: Piece | null) => {
        setPiece(next);
        window.history.replaceState(window.history.state, '', next ? `#${next.id}` : window.location.pathname + window.location.search);
    }, []);

    return (
        <MainLayout>
            <div dir="rtl" className="museum" style={LOOKS}>
                <Walk />
                <div className="relative">
                    <TimeLine />
                    {eras.map((era) => <EraRoom key={era.id} era={era} onOpen={show} />)}
                </div>
                <footer className="px-5 pb-6 pt-10 text-center">
                    <p className="mx-auto mb-4 max-w-2xl text-sm leading-relaxed text-muted-foreground">
                        اضغط على أي قطعة لتراها عن قرب وتعرف مصدرها. الأشكال المجسّمة تقريبية، صُنع كلٌّ منها من صورة واحدة. وعُدّلت إضاءة الصور وألوانها لتناسب العرض.
                    </p>
                    <SectionCredit by="mohamadNour" />
                </footer>
                <PieceView piece={piece} onClose={() => show(null)} onStep={(step) => piece && show(pieces[(pieces.indexOf(piece) + step + pieces.length) % pieces.length])} />
            </div>
        </MainLayout>
    );
}
