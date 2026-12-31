import React from 'react';
import SuitMark, { CourtMark } from '@/Domain/games/SuitMark';
import { cn } from '@/Lib/utils';
import type { Contract } from '../../_lib/trix';

/** The four things that cost, one in each corner: a queen, a king, a diamond and a trick. */
function AllMarks({ className }: { className?: string }): React.ReactElement {
  return (
    <span className={cn('sz-all-marks', className)}>
      <CourtMark rank={12} />
      <CourtMark rank={13} />
      <SuitMark suit="D" />
      <ContractMark contract="tricks" />
    </span>
  );
}

/** A contract as a picture: what it is about — the queens, the diamonds, the tricks, one king, the four runs. */
export default function ContractMark({ contract, className }: { contract: Contract; className?: string }): React.ReactElement {
  if (contract === 'complex') return <AllMarks className={className} />;
  if (contract === 'queens') return <CourtMark rank={12} className={className} />;
  if (contract === 'kingOfHearts') return <CourtMark rank={13} className={className} />;
  if (contract === 'diamonds') return <SuitMark suit="D" className={className} />;
  return (
    <svg viewBox="0 0 24 24" className={className} fill="currentColor" aria-hidden="true" focusable="false">
      {contract === 'tricks' ? (
        <>
          <rect x="7.6" y="1.6" width="8.8" height="12.4" rx="1.6" />
          <rect x="2.4" y="9.6" width="8.8" height="12.4" rx="1.6" transform="rotate(-9 6.8 15.8)" opacity="0.7" />
          <rect x="12.8" y="9.6" width="8.8" height="12.4" rx="1.6" transform="rotate(9 17.2 15.8)" opacity="0.7" />
        </>
      ) : (
        [
          [2, 7, 9],
          [7.4, 3, 16],
          [12.8, 5, 17],
          [18.2, 8, 7],
        ].map(([x, y, height]) => <rect key={x} x={x} y={y} width="3.8" height={height} rx="1.4" />)
      )}
    </svg>
  );
}
