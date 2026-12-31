import React from 'react';
import { SWEET_NAME } from '../../_lib/arbaa';
import { toThe } from '../../_lib/cast';
import { duelResult, outcomeFor } from '../../_lib/duelMatch';
import type { ArbaaTable } from '../../_lib/useArbaa';
import MatchEnd from '../match/MatchEnd';
import WinBurst from '../table/WinBurst';
import { Disc } from './Disc';
import MiniTin, { FourMark } from './MiniTin';

/** The end of a game: the tin as it was left, over the board. */
export default function ArbaaEnd({ table }: { table: ArbaaTable }): React.ReactElement {
  const { game, sitting, face, lastWord, record, startOver } = table;
  const { winner } = game;
  const friends = sitting.mode === 'friend';
  const outcome = outcomeFor(winner, sitting.human);
  const { title, result } = duelResult('arbaa', sitting, outcome);
  return (
    <div className="sz-end__panel">
      {(friends ? winner !== null : outcome === 'win') && <WinBurst marks={[<Disc key={0} player={winner ?? 1} />]} />}
      {friends ? (
        <div className="sz-tbl__result">
          <p className="sz-tbl__result-title">{winner ? `الفوز ${toThe(SWEET_NAME[winner])}!` : 'تعادل!'}</p>
          <div className="sz-end__score">
            <MiniTin state={game} />
          </div>
          <div className="sz-end__keys">
            <button type="button" onClick={() => startOver()} className="sz-tbl__go">
              لعبة جديدة
            </button>
          </div>
        </div>
      ) : (
        <MatchEnd
          title={title}
          record={record}
          line={lastWord && { ...lastWord, seat: face }}
          result={result}
          mark={<FourMark />}
          onAgain={() => startOver()}
        >
          <MiniTin state={game} />
        </MatchEnd>
      )}
    </div>
  );
}
