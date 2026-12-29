import '../yearWheel.css';

const SLICE = 100 / 12;

/** A small wheel of the twelve month colours, for the link to the year wheel. */
export default function YearWheelMark() {
  return (
    <svg viewBox="0 0 48 48" aria-hidden="true" className="yw h-14 w-14 shrink-0 -rotate-90">
      {Array.from({ length: 12 }, (_, i) => (
        <circle
          key={i} cx={24} cy={24} r={18} fill="none" strokeWidth={9} pathLength={100}
          strokeDasharray={`${SLICE - 1.2} ${100 - SLICE + 1.2}`} strokeDashoffset={-i * SLICE}
          style={{ stroke: `hsl(var(--yw-g${i}))` }}
        />
      ))}
      <circle cx={24} cy={24} r={8} className="fill-primary" />
    </svg>
  );
}
