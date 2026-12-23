/** The hadith's number inside the eight-pointed star of mosque ornament. */
export default function StarMedallion({ value }: { value: number }) {
  return (
    <span className="relative inline-flex h-12 w-12 items-center justify-center" aria-hidden="true">
      <svg viewBox="0 0 48 48" className="absolute inset-0 h-full w-full" focusable="false">
        <g className="fill-background stroke-primary" strokeWidth="1.5" strokeLinejoin="round">
          <rect x="9" y="9" width="30" height="30" rx="2" />
          <rect x="9" y="9" width="30" height="30" rx="2" transform="rotate(45 24 24)" />
          <rect x="9" y="9" width="30" height="30" rx="2" fill="none" className="stroke-sz-node" strokeWidth="1" />
        </g>
      </svg>
      <span className="relative font-mono text-sm font-bold tabular-nums text-foreground">{value}</span>
    </span>
  );
}
