import { ExternalLink } from 'lucide-react';
import type { Piece } from '@/Domain/museum/collection';

/** The whole story of a piece, with where it comes from and who photographed it. */
export function PieceStory({ piece }: { piece: Piece }) {
    return (
        <>
            <p className="text-base font-semibold leading-loose">{piece.text}</p>
            <p className="text-base leading-loose">{piece.more}</p>
            <dl className="grid gap-2.5 border-t border-border pt-4 text-sm [&>div]:grid [&>div]:grid-cols-[5.5rem_1fr] [&>div]:gap-2 [&_a]:underline [&_a]:underline-offset-4 [&_dt]:text-muted-foreground">
                <div><dt>من</dt><dd>{piece.from}</dd></div>
                <div><dt>محفوظة في</dt><dd>{piece.now}</dd></div>
                <div><dt>المادة</dt><dd>{piece.made}</dd></div>
                {piece.size && <div><dt>القياس</dt><dd>{piece.size}</dd></div>}
                <div>
                    <dt>المصدر</dt>
                    <dd>
                        <a href={piece.source.url} target="_blank" rel="noopener noreferrer">
                            {piece.source.name} <ExternalLink aria-hidden="true" className="inline size-3.5" />
                            <span className="sr-only"> (يُفتح في نافذة جديدة)</span>
                        </a>
                    </dd>
                </div>
                <div>
                    <dt>الصورة</dt>
                    <dd>
                        <a href={piece.photo.url} target="_blank" rel="noopener noreferrer">
                            <bdi>{piece.photo.by}</bdi> · <bdi>{piece.photo.license}</bdi>
                            <span className="sr-only"> (يُفتح في نافذة جديدة)</span>
                        </a>
                    </dd>
                </div>
            </dl>
        </>
    );
}
