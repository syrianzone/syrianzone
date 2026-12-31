import React, { useState } from 'react';
import { Share2 } from 'lucide-react';
import ShareImageDialog from '@/Components/share/ShareImageDialog';
import { gameBySlug, gameEntryHref } from '@/Domain/games/games';
import { worldColours, type WorldColours } from '../../_lib/worldColours';
import ResultCard, { type GameResult } from './ResultCard';

interface ShareResultProps {
  result: GameResult;
  /** The game's own drawing, large behind the result. */
  mark: React.ReactNode;
  /** What was made, over the numbers, in a game nobody else sat at. */
  scene?: (story: boolean) => React.ReactNode;
}

/** «شارك» at the end of a game: a picture of the result, in the colours of its world. */
export default function ShareResult({ result, mark, scene }: ShareResultProps): React.ReactElement {
  /** Set while the picture is open. */
  const [colours, setColours] = useState<WorldColours | null>(null);
  const score = result.sides.map(({ name, total }) => `${name} ${total}`).join('، ');
  return (
    <>
      <button type="button" onClick={(event) => setColours(worldColours(event.currentTarget))} className="sz-end__share">
        <Share2 className="size-5" aria-hidden="true" />
        شارك
      </button>
      {colours && (
        <ShareImageDialog
          open
          onOpenChange={(open) => !open && setColours(null)}
          filename={`syrian-zone-${result.slug}.png`}
          shareTitle={result.headline}
          shareText={`${result.headline} ${score}. ${result.question} https://syrian.zone${gameEntryHref(gameBySlug(result.slug))}${result.query ?? ''}`}
          allowThemeToggle={false}
          allowFormatToggle
          allowPostOnX
          analyticsModule={`game-${result.slug}`}
          renderCard={({ format, cardRef }) => <ResultCard result={result} colours={colours} mark={mark} scene={scene} format={format} cardRef={cardRef} />}
        />
      )}
    </>
  );
}
