import { memo } from 'react';
import { LINKS, PLACES, type LinkStatus, type PlaceId } from '@/Domain/atlas/telecom/network';
import { project } from '../../_lib/geometry';
import type { OverlayScale } from '../AtlasMap';

/** The status is the line's pattern, so it does not lean on colour. */
export const LINE_STYLE: Record<LinkStatus, { dash?: string; className: string }> = {
  operating: { className: 'stroke-foreground/80' },
  repair: { dash: '9 3 2 3', className: 'stroke-foreground/80' },
  unconfirmed: { dash: '2 4', className: 'stroke-foreground/80' },
  planned: { dash: '7 5', className: 'stroke-foreground/55' },
};

const at = (id: PlaceId) => project(PLACES[id].at[0], PLACES[id].at[1]);

const DRAWN = LINKS.map((link) => ({
  link,
  d: link.path ?? `M${(link.places ?? []).map((id) => { const { x, y } = at(id); return `${x.toFixed(1)} ${y.toFixed(1)}`; }).join('L')}`,
}));

const NODES = (Object.keys(PLACES) as PlaceId[]).map((id) => ({ id, ...at(id) }));

/** Where names go so they clear the nodes and lines, in drawing units. */
export const NAME_PLACES: Readonly<Record<string, { x: number; y: number }>> = {
  aleppo: { x: 408, y: 260 },
  damascus: { x: 326, y: 561 },
  daraa: { x: 298, y: 648 },
  latakia: { x: 276, y: 352 },
  quneitra: { x: 248, y: 625 },
  raqqa: { x: 560, y: 284 },
  sweida: { x: 354, y: 672 },
  tartus: { x: 290, y: 400 },
};

/** The published links between the named cities and out of the country: straight or gently bent, never a surveyed route. */
export const Cables = memo(function Cables({ labelSize, zoom, highlight }: OverlayScale & { highlight: string | null }) {
  const px = (width: number) => width / zoom;
  const dash = (status: LinkStatus) => LINE_STYLE[status].dash?.split(' ').map((part) => px(Number(part))).join(' ');
  const size = Math.min(labelSize, 18);

  return (
    <g fill="none" strokeLinejoin="round">
      {DRAWN.map(({ link, d }) => (
        <path key={link.id} d={d} strokeWidth={px(4.5)} vectorEffect="non-scaling-stroke" className={link.kind === 'sea' ? 'stroke-background' : 'stroke-card'} />
      ))}
      {DRAWN.map(({ link, d }) => (
        <path
          key={link.id}
          d={d}
          strokeWidth={px(highlight !== null && link.governorates.includes(highlight) ? 2.4 : 1.5)}
          strokeDasharray={dash(link.status)}
          vectorEffect="non-scaling-stroke"
          className={LINE_STYLE[link.status].className}
        />
      ))}
      {NODES.map((node) => (
        <circle key={node.id} cx={node.x} cy={node.y} r={px(Math.max(3.2, labelSize * 0.28))} strokeWidth={px(1.6)} vectorEffect="non-scaling-stroke" className="fill-card stroke-foreground" />
      ))}
      {highlight === null && (
        <g className="fill-muted-foreground" textAnchor="middle" dominantBaseline="middle" fontSize={size} fontWeight={500}>
          {LINKS.map((link) => link.label && (
            <text key={link.id} x={link.label.x} y={link.label.y - (link.label.onLine ? size * 0.85 : 0)}>{link.label.text}</text>
          ))}
        </g>
      )}
    </g>
  );
});
