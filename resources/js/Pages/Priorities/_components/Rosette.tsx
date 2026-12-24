import { INITIAL_TOPICS } from '../data';
import { pointsOf, type Plan } from '../_lib/plan';
import { PIECES, ROSETTE_SIZE, assignPieces } from '../_lib/rosette';
import { tileColor } from '../_lib/tiles';

const WHOLE = PIECES.map((piece) => piece.path).join(' ');
const SHADES = PIECES.map((piece) => piece.shade).join(' ');

/** The budget as 100 pieces of inlay, one to a point, each file in its own glaze. */
export default function Rosette({ plan, className }: { plan: Plan; className?: string }) {
  const owners = assignPieces(INITIAL_TOPICS.map((topic) => [topic.id, pointsOf(plan, topic.id)] as const));

  return (
    <svg viewBox={`0 0 ${ROSETTE_SIZE} ${ROSETTE_SIZE}`} className={className} aria-hidden="true">
      <path d={WHOLE} fill="hsl(var(--border))" />
      {PIECES.map((piece, i) => {
        const owner = owners[i];
        return owner && (
          <path key={i} d={piece.path} fill={tileColor(owner)} className="sz-piece"
            style={{ '--ring': piece.ring } as React.CSSProperties} />
        );
      })}
      <path d={SHADES} fill="hsl(var(--foreground) / 0.12)" />
      <path d={WHOLE} fill="none" stroke="hsl(var(--card))" strokeWidth={2} strokeLinejoin="round" />
    </svg>
  );
}
