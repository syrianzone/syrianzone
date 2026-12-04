import React, { useId } from 'react';
import { User } from 'lucide-react';
import { cn } from '@/Lib/utils';
import { SectDetail } from './SectDetail';

export type CardSuitId = 'spades' | 'clubs' | 'hearts' | 'diamonds';

export interface SuitMeta {
    id: CardSuitId;
    glyph: string;
    labelAr: string;
    branchTitle: string;
    isRed: boolean;
}

export const SUITS: Record<CardSuitId, SuitMeta> = {
    spades: {
        id: 'spades',
        glyph: '♠',
        labelAr: 'البستوني',
        branchTitle: 'المخابرات والأمن',
        isRed: false,
    },
    clubs: {
        id: 'clubs',
        glyph: '♣',
        labelAr: 'السباتي',
        branchTitle: 'الجيش والقوات المسلحة',
        isRed: false,
    },
    hearts: {
        id: 'hearts',
        glyph: '♥',
        labelAr: 'الكبّة',
        branchTitle: 'الميليشيات والشبيحة',
        isRed: true,
    },
    diamonds: {
        id: 'diamonds',
        glyph: '♦',
        labelAr: 'الديناري',
        branchTitle: 'رجال الأعمال وتمويل النظام',
        isRed: true,
    },
};

export type DeckCardStatus = 'death' | 'life' | 'prison' | 'trial' | 'detained' | 'wanted';

export interface DeckCardItem {
    id: string;
    rank: string;
    suit: CardSuitId;
    name: string;
    role: string;
    sect?: string | null;
    photo: string | null;
    status: DeckCardStatus;
    stampText?: string;
    isAce?: boolean;
    verdictId?: string;
    detainedRole?: string;
}

const STAMP_STYLE: Record<Exclude<DeckCardStatus, 'wanted'>, string> = {
    death: 'border-destructive text-destructive ring-destructive/35 bg-card/85',
    life: 'border-primary text-primary ring-primary/35 bg-card/85',
    prison: 'border-primary text-primary ring-primary/35 bg-card/85',
    trial: 'border-warning text-warning ring-warning/40 bg-card/90',
    detained: 'border-foreground/80 text-foreground ring-foreground/25 bg-card/85',
};

const STATUS_SR_LABEL: Record<DeckCardStatus, string> = {
    death: 'محكوم بالإعدام',
    life: 'محكوم بالمؤبد',
    prison: 'محكوم بالسجن',
    trial: 'قيد المحاكمة',
    detained: 'موقوف',
    wanted: 'مطلوب',
};

function CornerIndex({
    rank,
    glyph,
    isRed,
    mirrored = false,
}: {
    rank: string;
    glyph: string;
    isRed: boolean;
    mirrored?: boolean;
}) {
    return (
        <div
            aria-hidden="true"
            dir="ltr"
            className={cn(
                'pointer-events-none absolute flex flex-col items-center leading-none select-none',
                mirrored ? 'bottom-2 end-2 rotate-180' : 'top-2 start-2',
                isRed ? 'text-destructive' : 'text-foreground',
            )}
        >
            <span className="text-xs font-black tracking-tight tabular-nums sm:text-sm">
                {rank}
            </span>
            <span className="mt-0.5 text-sm leading-none sm:text-base">{glyph}</span>
        </div>
    );
}

export function PlayingCard({
    card,
    onSelect,
}: {
    card: DeckCardItem;
    onSelect: (card: DeckCardItem) => void;
}) {
    const suit = SUITS[card.suit];
    const hasStamp = card.status !== 'wanted' && Boolean(card.stampText);
    const sectDetailId = useId();
    const hasSect = Boolean(card.sect?.trim());

    return (
        <button
            type="button"
            onClick={() => onSelect(card)}
            aria-label={`${card.name} — ${suit.branchTitle} — بطاقة ${card.rank} — ${STATUS_SR_LABEL[card.status]}`}
            aria-describedby={hasSect ? sectDetailId : undefined}
            className={cn(
                'group relative flex w-full flex-col items-center justify-center gap-3 overflow-hidden rounded-2xl border bg-card px-3 py-6 text-center shadow-sm transition-all duration-200',
                'hover:-translate-y-1 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2',
                !hasSect && 'aspect-[5/7]',
                card.isAce
                    ? 'border-primary/60 ring-1 ring-primary/20'
                    : card.status === 'death'
                      ? 'border-destructive/50'
                      : 'border-border hover:border-foreground/30',
            )}
        >
            {/* Mirrored playing-card corners */}
            <CornerIndex rank={card.rank} glyph={suit.glyph} isRed={suit.isRed} />
            <CornerIndex rank={card.rank} glyph={suit.glyph} isRed={suit.isRed} mirrored />

            {/* Subtle watermark suit behind portrait */}
            <span
                aria-hidden="true"
                className={cn(
                    'pointer-events-none absolute inset-x-0 top-1/2 -translate-y-1/2 text-center text-8xl leading-none opacity-[0.035] select-none',
                    suit.isRed ? 'text-destructive' : 'text-foreground',
                )}
            >
                {suit.glyph}
            </span>

            {/* Center portrait frame + optional judicial rubber stamp */}
            <div className="relative z-10 mx-auto w-[70%] max-w-[132px]">
                <div
                    className={cn(
                        'relative aspect-square w-full overflow-hidden rounded-xl border bg-muted shadow-xs',
                        card.status === 'death' ? 'border-destructive/50' : 'border-border',
                    )}
                >
                    {card.photo ? (
                        <img
                            src={card.photo}
                            alt=""
                            loading="lazy"
                            className={cn(
                                'h-full w-full object-cover transition-transform duration-300 group-hover:scale-105',
                                (card.status === 'death' || card.status === 'detained') && 'grayscale-[25%]',
                            )}
                        />
                    ) : (
                        <div className="flex h-full w-full items-center justify-center text-muted-foreground">
                            <User className="h-9 w-9" aria-hidden="true" />
                        </div>
                    )}
                </div>

                {hasStamp && card.status !== 'wanted' && (
                    <span
                        aria-hidden="true"
                        className={cn(
                            'pointer-events-none absolute bottom-1.5 inset-x-0 mx-auto w-fit -rotate-12 rounded-sm border-2 px-3 py-1 text-xs font-black tracking-wide shadow-md ring-1 ring-inset backdrop-blur-[1.5px] whitespace-nowrap sm:text-[13px]',
                            STAMP_STYLE[card.status],
                        )}
                    >
                        {card.stampText}
                    </span>
                )}
            </div>

            {/* Name & Role */}
            <div className="relative z-10 px-2 pt-1">
                <div className="line-clamp-2 text-xs font-extrabold leading-snug text-foreground sm:text-sm">
                    {card.name}
                </div>
                {card.role && (
                    <div className="mt-1 line-clamp-2 text-[11px] leading-snug text-muted-foreground">
                        {card.role}
                    </div>
                )}
                <SectDetail sect={card.sect} id={sectDetailId} />
            </div>
        </button>
    );
}
