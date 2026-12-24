import type { ReactNode, SVGProps } from 'react';
import type { ShareBrandTokens } from '@/Lib/theme';
import { INITIAL_TOPICS } from '../data';
import { leaders, pointsOf, type Plan } from '../_lib/plan';
import { PIECES, ROSETTE_SIZE, assignPieces, markPlaces } from '../_lib/rosette';
import { pictureTile, tileColor } from '../_lib/tiles';
import { TOPIC_ICONS } from './topicIcons';

const WHOLE = PIECES.map((piece) => piece.path).join(' ');
const SHADES = PIECES.map((piece) => piece.shade).join(' ');

const pointsInOrder = (plan: Plan) => INITIAL_TOPICS.map((topic) => [topic.id, pointsOf(plan, topic.id)] as const);

interface InlayProps extends SVGProps<SVGSVGElement> {
  plan: Plan;
  tile: (topicId: string) => string;
  empty: string;
  shade: string;
  ground: string;
  pieceClass?: string;
  children?: ReactNode;
}

function Inlay({ plan, tile, empty, shade, ground, pieceClass, children, ...svg }: InlayProps) {
  const owners = assignPieces(pointsInOrder(plan));

  return (
    <svg viewBox={`0 0 ${ROSETTE_SIZE} ${ROSETTE_SIZE}`} aria-hidden="true" xmlns="http://www.w3.org/2000/svg" {...svg}>
      <path d={WHOLE} fill={empty} />
      {PIECES.map((piece, i) => {
        const owner = owners[i];
        return owner && (
          <path key={i} d={piece.path} fill={tile(owner)} className={pieceClass}
            style={{ '--ring': piece.ring } as React.CSSProperties} />
        );
      })}
      <path d={SHADES} fill={shade} />
      <path d={WHOLE} fill="none" stroke={ground} strokeWidth={2} strokeLinejoin="round" />
      {children}
    </svg>
  );
}

/** The budget as 100 pieces of inlay, one to a point, each file in its own glaze. */
export default function Rosette({ plan, className }: { plan: Plan; className?: string }) {
  return (
    <Inlay plan={plan} className={className} pieceClass="sz-piece" tile={tileColor}
      empty="hsl(var(--border))" shade="hsl(var(--foreground) / 0.12)" ground="hsl(var(--card))" />
  );
}

const MARK = 14;
const HEART = 36;

/** The same rosette in a saved picture: still, each file marked with its icon, and the one that leads in the heart. */
export function PictureRosette({ plan, size, tokens }: { plan: Plan; size: number; tokens: ShareBrandTokens }) {
  const tile = (topicId: string) => pictureTile(topicId, tokens.isDark);
  const marks = markPlaces(pointsInOrder(plan));
  const first = leaders(plan);
  const Heart = first.length === 1 && TOPIC_ICONS[first[0].id];

  return (
    <Inlay plan={plan} width={size} height={size} style={{ display: 'block', flexShrink: 0 }} tile={tile}
      empty={tokens.border} shade={tokens.isDark ? 'rgba(255,255,255,0.13)' : 'rgba(23,26,46,0.13)'} ground={tokens.ground}>
      {marks.map(({ id, x, y }) => <circle key={id} cx={x} cy={y} r={MARK * 0.82} fill={tokens.ground} />)}
      {marks.map(({ id, x, y }) => {
        const Icon = TOPIC_ICONS[id];
        return <Icon key={id} x={x - MARK / 2} y={y - MARK / 2} width={MARK} height={MARK} color={tile(id)} strokeWidth={2.4} />;
      })}
      {Heart && (
        <Heart x={(ROSETTE_SIZE - HEART) / 2} y={(ROSETTE_SIZE - HEART) / 2} width={HEART} height={HEART} color={tile(first[0].id)} />
      )}
    </Inlay>
  );
}
