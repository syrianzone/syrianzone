import { citationAnchor, citationNumber, type DatasetId, type SourceId } from '@/Domain/atlas/telecom/sources';

/** The numbers of a statement's sources, each linking to its entry at the foot of the page. */
export function Cite({ sources = [], datasets = [] }: { sources?: readonly SourceId[]; datasets?: readonly DatasetId[] }) {
  const ids = [...datasets, ...sources].sort((a, b) => citationNumber(a) - citationNumber(b));
  return (
    <span className="ms-1 inline-flex gap-1 whitespace-nowrap align-super text-[11px] font-normal leading-none">
      {ids.map((id) => (
        <a key={id} href={`#${citationAnchor(id)}`} aria-label={`المصدر ${citationNumber(id)}`} className="text-primary underline-offset-2 hover:underline">
          <span dir="ltr" className="tabular-nums">[{citationNumber(id)}]</span>
        </a>
      ))}
    </span>
  );
}
