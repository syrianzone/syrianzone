import type { CSSProperties } from 'react';
import { bandUrl, pictureUrl, piecesOf, placeUrl, type Era, type Piece } from '@/Domain/museum/collection';

function Exhibit({ piece, onOpen }: { piece: Piece; onOpen: (piece: Piece) => void }) {
    const [width, height] = piece.view;
    return (
        <article id={piece.id} data-rest={piece.rest} data-span={piece.span} data-lead={piece.lead} data-pair={piece.pair} className="museum-exhibit" style={{ '--ratio': width / height } as CSSProperties}>
            <div className="museum-scene">
                <img src={pictureUrl(piece.id)} alt="" width={width} height={height} loading="lazy" decoding="async" />
            </div>
            <div className="museum-tag">
                <p className="museum-years">{piece.when}</p>
                <h3><button type="button" onClick={() => onOpen(piece)}>{piece.name}</button></h3>
                {piece.lead && (
                    <>
                        <p>{piece.text}</p>
                        <span aria-hidden="true" className="museum-button">{piece.form === 'picture' ? 'انظر عن قرب' : 'أدِر القطعة'}</span>
                    </>
                )}
            </div>
        </article>
    );
}

/** One era: a photograph of its place, a strip of its own ornament, then its pieces on the wall. */
export function EraRoom({ era, onOpen }: { era: Era; onOpen: (piece: Piece) => void }) {
    const { place } = era;
    return (
        <section id={era.id} data-era={era.id} aria-labelledby={`${era.id}-name`} className="museum-era">
            <div className="museum-place">
                <img
                    src={placeUrl(era.id)}
                    srcSet={`${placeUrl(era.id, true)} 1000w, ${placeUrl(era.id)} 1700w`}
                    sizes="(max-width: 63.99rem) 100vw, 80vw"
                    alt={place.name}
                    loading="lazy"
                    decoding="async"
                />
                <div className="museum-words">
                    <p className="museum-years">{era.years}</p>
                    <h2 id={`${era.id}-name`}>{era.name}</h2>
                    <p>{era.text}</p>
                </div>
                <p className="museum-credit">
                    {place.name} · <a href={place.url} target="_blank" rel="noopener noreferrer">تصوير <bdi>{place.by}</bdi> · <bdi>{place.license}</bdi><span className="sr-only"> (يُفتح في نافذة جديدة)</span></a>
                </p>
            </div>
            <div aria-hidden="true" className="museum-band" style={{ backgroundImage: `url("${bandUrl(era.id)}")` }} />
            <div className="museum-room">
                {piecesOf(era.id).map((piece) => <Exhibit key={piece.id} piece={piece} onOpen={onOpen} />)}
            </div>
        </section>
    );
}
