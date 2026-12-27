import React from 'react';
import { cn } from '@/Lib/utils';
import { toName, toThe } from '../../_lib/cast';
import { streakText } from '../../_lib/place';
import type { Side } from '../../_lib/tawla/board';
import type { Match } from '../../_lib/tawla/match';
import { WATCHER_NAMES } from '../../_lib/tawla/talk';
import type { TawlaTable } from '../../_lib/tawla/useTawla';
import { GameAppAtEnd } from '../match/GameApp';
import PlaceRow from '../match/PlaceRow';
import ShareResult from '../match/ShareResult';
import { star } from './art';
import { Person } from './People';
import { Tea } from './Tea';
import { WATCHER_LOOKS } from './watchers';

/** The star of the box, for the picture that is shared. */
const Mark = (): React.ReactElement => (
  <svg viewBox="0 0 100 100" width="100%" height="100%" aria-hidden="true">
    <path fill="currentColor" fillRule="evenodd" d={`${star(50, 50, 48)}${star(50, 50, 34)}${star(50, 50, 26)}${star(50, 50, 12)}`} />
  </svg>
);

const winnerOf = ({ score }: Match): Side => (score[0] > score[1] ? 0 : 1);

type BillProps = Pick<TawlaTable, 'match' | 'names' | 'face' | 'watchers' | 'record'> & { onAgain: () => void; onLeave: () => void };

/** The end of a match: what the café writes down, who pays it, and which of the two watchers knew what he was saying. */
export function Bill({ match, names, face, watchers: { knower, heeded }, record, onAgain, onLeave }: BillProps): React.ReactElement {
  const { score, caught, kind } = match;
  const winner = winnerOf(match);
  const loser = names[winner === 0 ? 1 : 0];
  const friends = face === null;
  const won = winner === 0;
  const streak = friends ? null : streakText(record.stats.streak);
  const payer = friends ? `عال${loser.slice(2)}` : won ? `على ${loser}` : 'عليك';
  const lines = [
    { label: 'شاي', value: String(score[0] + score[1]) },
    { label: kind === 'mahbouseh' ? 'حجار محبوسة' : 'حجار مضروبة', value: `${names[0]} ${caught[0]}، ${names[1]} ${caught[1]}` },
    ...WATCHER_NAMES.map((name, i) => ({ label: `نصايح ${name}`, value: heeded[i] > 0 ? `${heeded[i]}، ببلاش` : 'ولا وحدة' })),
  ];
  return (
    <div className="sz-tawla__bill">
      <div className="sz-tawla__paper" data-focus-rest="" tabIndex={-1}>
        <h2>الحساب {payer}!</h2>
        <p className="sz-tawla__final">
          <span className={cn(won && 'sz-tawla__final--won')}>
            {names[0]} <b>{score[0]}</b>
          </span>
          <Tea full />
          <span className={cn(!won && 'sz-tawla__final--won')}>
            <b>{score[1]}</b> {names[1]}
          </span>
        </p>
        <dl>
          {lines.map(({ label, value }) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
        <div className="sz-tawla__reveal">
          {WATCHER_LOOKS.map((look, i) => (
            <p key={WATCHER_NAMES[i]} className={cn(i === knower && 'sz-tawla__reveal--knows')}>
              <span aria-hidden="true">
                <Person look={look} mood={i === knower ? 'happy' : 'sad'} />
              </span>
              <b>{WATCHER_NAMES[i]}</b>
              {i === knower ? 'هو اللي بيفهم' : 'طلع ما بيفهم'}
            </p>
          ))}
        </div>
        {!friends && <PlaceRow place={record.place} promoted={record.promoted} />}
        <div className="sz-tawla__foot">
          <button type="button" className="sz-tawla__go" onClick={onAgain}>
            كمان مباراة
          </button>
          {!friends && (
            <ShareResult
              result={{
                slug: 'tawla',
                won,
                headline: won ? `الشاي على ${names[1]}!` : `الفوز ${toName(names[1])}`,
                question: won ? 'مين بيغلبني؟' : 'مين بياخد بتاري؟',
                streak,
                sides: [
                  { name: 'أنا', total: String(score[0]), faces: [], mine: true, won },
                  { name: names[1], total: String(score[1]), faces: [face], won: !won },
                ],
              }}
              mark={<Mark />}
            />
          )}
          <button type="button" className="sz-tawla__other" onClick={onLeave}>
            تغيير اللعبة
          </button>
        </div>
      </div>
      <GameAppAtEnd />
    </div>
  );
}

/** Over the board when a game is over: whose it is, and for how many glasses. */
export function GameOver({ match: { won, score }, names, finished, onNext }: { match: Match; names: readonly [string, string]; finished: boolean; onNext: () => void }): React.ReactElement {
  const title = !won ? 'ما حدا فيه يتحرّك!' : won.by === 0 && names[0] === 'أنت' ? 'الدور إلك!' : `الدور ${names[0] === 'أنت' ? toName(names[1]) : toThe(names[won.by])}!`;
  const how = { off: 'كاسة شاي', mars: 'مارس! كاستين شاي', mother: 'انمسك الحجر الأخير! كاستين شاي' };
  return (
    <div className="sz-tawla__over" role="group" aria-label={title}>
      <p>{title}</p>
      {won && (
        <span className="sz-tea-glasses" aria-hidden="true">
          {Array.from({ length: won.points }, (_, i) => (
            <Tea key={i} full />
          ))}
        </span>
      )}
      <p>{won ? how[won.how] : 'تعادل، وبلا شاي'}</p>
      <button type="button" className="sz-tawla__go" onClick={onNext}>
        {finished ? 'هاتوا الحساب' : 'الدور التالي'}
      </button>
      <span className="sr-only">
        {names[0]} {score[0]}، {names[1]} {score[1]}
      </span>
    </div>
  );
}
