import React from 'react';
import { SUIT_NAME_AR, type Suit } from '@/Domain/games/cards';
import SuitMark from '@/Domain/games/SuitMark';
import { points } from '../../_lib/points';
import { ScorePortal } from '../HeaderPortal';
import BarScore from './BarScore';
import TrickTrack from './TrickTrack';

interface Side {
  label: string;
  score: number;
  tricks: number;
}

interface TrickBarProps {
  /** The side drawn at the start of the line, in the lamp's colour. */
  ours: Side;
  theirs: Side;
  contract: { value: number; ours: boolean; suit: Suit | null; from: string } | null;
}

/**
 * The round as a tug of war: thirteen tricks between the two scores, each side
 * filling from its own end, and the contract standing as a flag where the
 * bidder has to reach.
 */
export default function TrickBar({ ours, theirs, contract }: TrickBarProps): React.ReactElement {
  return (
    <>
      <p className="sr-only">
        {contract
          ? `الطلب ${contract.value} ${contract.from}${contract.suit ? `، الطرنيب ${SUIT_NAME_AR[contract.suit]}` : ''}. أكلات ${ours.label} ${ours.tricks}، أكلات ${theirs.label} ${theirs.tricks}`
          : ''}
      </p>
      <ScorePortal>
        <div className="sz-bar">
          <BarScore label={ours.label} value={points(ours.score)} lamp />
          <TrickTrack
            ours={ours.tricks}
            theirs={theirs.tricks}
            flag={contract && { ...contract, mark: contract.suit && <SuitMark suit={contract.suit} className="size-3.5" /> }}
          />
          <BarScore label={theirs.label} value={points(theirs.score)} />
        </div>
      </ScorePortal>
    </>
  );
}
