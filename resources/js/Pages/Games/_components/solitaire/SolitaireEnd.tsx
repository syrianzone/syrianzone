import React from 'react';
import { SUITS } from '@/Domain/games/cards';
import { clock } from '../../_lib/clock';
import { daysText } from '../../_lib/daily';
import type { SolitaireTable } from '../../_lib/useSolitaire';
import { GameAppAtEnd } from '../match/GameApp';
import ShareResult from '../match/ShareResult';
import WinBurst from '../table/WinBurst';
import Orange from './Orange';
import OrangeTree from './OrangeTree';

const FULL = 13;

/** Every tree in the yard is full: the time, another deal, or a picture of it. */
export default function SolitaireEnd({ table }: { table: SolitaireTable }): React.ReactElement {
  const { seconds, moves, best, newBest, kind, days } = table;
  const today = kind === 'today';
  const time = clock(seconds);
  const streak = today ? daysText(days) : null;
  return (
    <div className="sz-end__panel" dir="rtl">
      <WinBurst marks={[<Orange key={0} />]} />
      <div className="sz-tbl__result">
        <p className="sz-tbl__result-title">خلّصتها!</p>
        {(newBest || streak) && <p className="sz-end__streak">{newBest ? 'أسرع وقت لهلأ!' : streak}</p>}
        <div dir="ltr" className="sz-solo__orchard">
          {SUITS.map((suit) => (
            <OrangeTree key={suit} suit={suit} count={FULL} />
          ))}
        </div>
        <dl className="sz-end__sums">
          <div className="sz-end__record">
            <dt>الوقت</dt>
            <dd dir="ltr">{time}</dd>
          </div>
          <div>
            <dt>الحركات</dt>
            <dd>{moves}</dd>
          </div>
          {!newBest && (
            <div>
              <dt>أفضل وقت</dt>
              <dd dir="ltr">{clock(best)}</dd>
            </div>
          )}
        </dl>
        <div className="sz-end__keys">
          <button type="button" onClick={() => table.start('any')} className="sz-tbl__go">
            {today ? 'دست تاني' : 'دست جديد'}
          </button>
          <ShareResult
            result={{
              slug: 'solitare',
              won: true,
              headline: today ? 'خلّصت دست اليوم!' : 'خلّصت السوليتير!',
              sides: [
                { name: 'الوقت', total: time, faces: [], mine: true },
                { name: 'الحركات', total: String(moves), faces: [] },
              ],
              streak,
              question: 'مين أسرع؟',
              query: today ? '?today' : undefined,
            }}
            mark={
              <svg viewBox="0 0 24 24" fill="currentColor">
                <circle cx="12" cy="14.6" r="8.2" />
              </svg>
            }
            scene={() => (
              <div style={{ display: 'flex', justifyContent: 'center', gap: 10, direction: 'ltr' }}>
                {SUITS.map((suit) => (
                  <div key={suit} style={{ width: 64, height: 84 }}>
                    <OrangeTree suit={suit} count={FULL} still />
                  </div>
                ))}
              </div>
            )}
          />
        </div>
        <GameAppAtEnd />
      </div>
    </div>
  );
}
