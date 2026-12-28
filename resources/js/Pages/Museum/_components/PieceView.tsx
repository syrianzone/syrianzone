import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { ArrowLeft, ArrowRight, ZoomIn, ZoomOut } from 'lucide-react';
import { Button } from '@/Components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/Components/ui/dialog';
import { pictureUrl, type Piece } from '@/Domain/museum/collection';
import { cn } from '@/Lib/utils';
import type { Turntable } from '../_lib/turntable';
import { PieceStory } from './PieceStory';

/** A piece under the hand: turned from its photograph, or just the photograph where that cannot be. */
function Turning({ piece }: { piece: Piece }) {
    const canvasRef = useRef<HTMLCanvasElement>(null);
    const table = useRef<Turntable | null>(null);
    const hand = useRef<{ x: number; y: number } | null>(null);
    const [ready, setReady] = useState(false);

    useEffect(() => {
        let live = true;
        let made: Turntable | null = null;
        import('../_lib/turntable').then(async ({ Turntable: Table }) => {
            if (!live || !canvasRef.current) return;
            made = new Table(canvasRef.current, piece, window.matchMedia('(prefers-reduced-motion: reduce)').matches);
            await made.open();
            if (!live) return;
            table.current = made;
            setReady(true);
        }).catch(() => {});
        return () => {
            live = false;
            table.current = null;
            made?.close();
        };
    }, [piece]);

    const release = () => (hand.current = null);
    return (
        <>
            <img src={pictureUrl(piece.id)} alt={piece.name} className={cn('absolute inset-0 m-auto max-h-[78%] max-w-[78%] object-contain transition-opacity', ready && 'opacity-0')} />
            <canvas
                ref={canvasRef}
                aria-hidden="true"
                data-ready={ready}
                className="absolute inset-0 size-full cursor-grab touch-pan-y active:cursor-grabbing"
                onPointerDown={(event: PointerEvent<HTMLCanvasElement>) => {
                    event.currentTarget.setPointerCapture(event.pointerId);
                    hand.current = { x: event.clientX, y: event.clientY };
                    table.current?.hold();
                }}
                onPointerMove={(event) => {
                    if (!hand.current) return;
                    table.current?.drag(event.clientX - hand.current.x, event.clientY - hand.current.y);
                    hand.current = { x: event.clientX, y: event.clientY };
                }}
                onPointerUp={release}
                onPointerCancel={release}
            />
            {ready && <Zoom onStep={(step) => table.current?.closer(step)} hint="اسحب القطعة لتدور" />}
        </>
    );
}

/** A flat picture, brought closer inside its own small window. */
function Flat({ piece }: { piece: Piece }) {
    const [zoom, setZoom] = useState(1);
    const windowRef = useRef<HTMLDivElement>(null);
    useEffect(() => {
        const box = windowRef.current;
        box?.scrollTo({ top: (box.scrollHeight - box.clientHeight) / 2, left: (Math.sign(box.scrollLeft) || -1) * ((box.scrollWidth - box.clientWidth) / 2) });
    }, [zoom]);
    return (
        <>
            <div ref={windowRef} tabIndex={0} role="group" aria-label="الصورة" className="absolute inset-0 overflow-auto overscroll-contain">
                <img
                    src={pictureUrl(piece.id, true)}
                    alt={piece.name}
                    style={{ width: `${zoom * 100}%`, height: `${zoom * 100}%`, backgroundImage: `url("${pictureUrl(piece.id)}")` }}
                    className="block max-w-none bg-contain bg-center bg-no-repeat object-contain"
                />
            </div>
            <Zoom onStep={(step) => setZoom((now) => Math.min(4, Math.max(1, now * step)))} />
        </>
    );
}

export function Zoom({ onStep, hint }: { onStep: (step: number) => void; hint?: string }) {
    return (
        <div className="absolute inset-x-0 bottom-3 flex items-center justify-center gap-2">
            <Button variant="outline" size="icon" aria-label="تقريب" onClick={() => onStep(1.5)} className="rounded-full"><ZoomIn aria-hidden="true" /></Button>
            <Button variant="outline" size="icon" aria-label="إبعاد" onClick={() => onStep(1 / 1.5)} className="rounded-full"><ZoomOut aria-hidden="true" /></Button>
            {hint && <span className="rounded-full bg-background px-3 py-1.5 text-sm font-semibold">{hint}</span>}
        </div>
    );
}

/** The close look at one piece, with its card. */
export function PieceView({ piece, onStep, onClose }: { piece: Piece | null; onStep: (step: 1 | -1) => void; onClose: () => void }) {
    return (
        <Dialog open={piece !== null} onOpenChange={(open) => !open && onClose()}>
            {piece && (
                <DialogContent
                    dir="rtl"
                    onOpenAutoFocus={(event) => {
                        event.preventDefault();
                        (event.currentTarget as HTMLElement).focus();
                    }}
                    onKeyDown={(event) => {
                        if (event.key === 'ArrowLeft') onStep(1);
                        if (event.key === 'ArrowRight') onStep(-1);
                    }}
                    className="museum-view max-w-5xl gap-0 overflow-hidden p-0 text-foreground outline-none max-lg:h-[calc(100dvh-2rem)] max-lg:grid-rows-[45%_1fr] lg:h-[min(42rem,calc(100dvh-2rem))] lg:grid-cols-[23rem_1fr]"
                >
                    <div data-era={piece.era} className="museum-closeup relative overflow-hidden lg:order-last">
                        {piece.form === 'picture' ? <Flat key={piece.id} piece={piece} /> : <Turning key={piece.id} piece={piece} />}
                    </div>
                    <div className="flex min-h-0 flex-col">
                        <div className="grid min-h-0 flex-1 content-start gap-3 overflow-y-auto overscroll-contain p-5 lg:p-7">
                            <div className="pe-8">
                                <DialogTitle className="text-3xl font-bold leading-snug">{piece.name}</DialogTitle>
                                <p className="mt-1 museum-years">{piece.when}</p>
                            </div>
                            <DialogDescription className="sr-only">{piece.text}</DialogDescription>
                            <PieceStory piece={piece} />
                        </div>
                        <div className="flex items-center justify-between gap-2 border-t border-border p-3 lg:px-7">
                            <Button variant="ghost" onClick={() => onStep(-1)}><ArrowRight aria-hidden="true" />السابقة</Button>
                            <Button variant="ghost" onClick={() => onStep(1)}>التالية<ArrowLeft aria-hidden="true" /></Button>
                        </div>
                    </div>
                </DialogContent>
            )}
        </Dialog>
    );
}
