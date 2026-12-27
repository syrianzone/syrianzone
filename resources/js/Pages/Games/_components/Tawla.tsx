import React from 'react';
import { confirmDialog } from '@/Lib/confirm';
import { isFinished } from '../_lib/tawla/match';
import type { Kept } from '../_lib/tawla/kept';
import { kindName } from '../_lib/tawla/names';
import { useTawla, type TawlaTable } from '../_lib/tawla/useTawla';
import { useFocusRescue } from '../_lib/useFocusRescue';
import type { AnyMood } from './table/Face';
import TableMenu from './table/TableMenu';
import { Bill, GameOver } from './tawla/Bill';
import { Board } from './tawla/Board';
import { Cafe } from './tawla/Cafe';
import { Door } from './tawla/Door';
import { HowTo } from './tawla/HowTo';
import { Keys } from './tawla/Keys';
import { People } from './tawla/People';
import { TawlaBar } from './tawla/TawlaBar';
import './table.css';
import './table/players.css';
import './match/match.css';
import './tawla/tawla.css';
import './tawla/board.css';
import './tawla/cafe.css';
import './tawla/sheets.css';

/** How whoever sits across takes it. */
function moodOf({ match: { phase, won, turn }, said }: TawlaTable): AnyMood {
  if (phase === 'over') return won?.by === 1 ? 'happy' : won ? 'sad' : 'calm';
  if (phase === 'stuck' && turn === 1) return 'angry';
  return said?.who === 'rival' ? 'happy' : 'calm';
}

/** Whose turn it is, when nobody here is to throw. */
function stateOf({ match: { phase, turn, toss }, names, face, settled }: TawlaTable): string {
  if (!settled && phase !== 'move') return '';
  if (toss && phase === 'throw') return turn === 0 && face !== null ? 'البداية إلك' : `البداية لـ${names[turn]}`;
  if (phase === 'stuck') return 'ما في مطرح!';
  if (phase === 'over') return '';
  return turn === 0 && face !== null ? 'دورك' : `دور ${names[turn]}`;
}

/** What the key says to whoever is to throw. */
function throwingOf({ mayThrow, match: { phase, toss, turn }, names, face }: TawlaTable): string | null {
  if (!mayThrow) return null;
  if (phase === 'start') return toss ? 'تعادل، كمان مرة' : 'مين بيبدا؟';
  return face === null ? `ارموا يا ${names[turn].slice(2)}` : 'ارموا الزهر';
}

/** «طاولة الزهر»: a table in an old café, somebody across it, and two who watch and know better. */
export default function Tawla(): React.ReactElement {
  const table = useTawla();
  const { screen, kept, match, names, face, said, advice, moves } = table;
  const root = useFocusRescue<HTMLDivElement>(['.sz-tawla__over', '[data-focus-group="points"]', '.sz-tawla__keys', '.sz-tawla__choices']);
  const playing = screen === 'table';
  const mayAsk = moves.length > 0 && match.phase === 'move';

  /** A match that has begun is not lost without a yes. */
  const mayDrop = async (): Promise<boolean> =>
    kept.waiting === null || confirmDialog({ title: 'بدء مباراة جديدة؟', description: 'ستضيع المباراة الحالية.', confirmText: 'مباراة جديدة', cancelText: 'متابعة اللعب', destructive: true });
  const leave = async (): Promise<void> => {
    if (!(await mayDrop())) return;
    table.keep({ waiting: null });
    table.leave();
  };
  const choose = async (part: Partial<Kept>): Promise<void> => {
    if (await mayDrop()) table.keep({ ...part, waiting: null });
  };
  const sit = async (goOn: boolean): Promise<void> => {
    if (goOn || (await mayDrop())) table.sit(goOn);
  };

  return (
    <>
      <div role="status" className="sr-only">
        {table.announcement}
      </div>
      <TableMenu
        scores={[
          { label: names[0], value: match.score[0], ours: true },
          { label: names[1], value: match.score[1] },
        ]}
        stats={face === null ? undefined : table.record.stats}
        onNew={() => void leave()}
      />
      <TawlaBar names={names} match={screen === 'door' || screen === 'how' ? { ...match, score: [0, 0] } : match} open={playing} />
      <div ref={root} className="sz-tawla">
        {!playing && <Cafe />}
        {screen === 'door' && <Door kept={kept} onChoose={(part) => void choose(part)} onSit={(goOn) => void sit(goOn)} />}
        {screen === 'how' && (
          <div className="sz-tawla__bill">
            <div className="sz-tawla__paper" data-focus-rest="" tabIndex={-1}>
              <h2>كيف منلعب {kindName(kept.kind)}؟</h2>
              <HowTo kinds={[kept.kind]} />
              <div className="sz-tawla__foot">
                <button type="button" className="sz-tawla__go" onClick={table.understood}>
                  يلا!
                </button>
              </div>
            </div>
          </div>
        )}
        {playing && (
          <div className="sz-tawla__table">
            <div className="sz-tawla__cafe">
              <Cafe />
              <People face={face} mood={moodOf(table)} said={said} side={match.turn} advice={advice} onHeed={table.heed} />
            </div>
            <div className="sz-tawla__middle">
              <Board match={match} names={names} reader={face === null ? match.turn : 0} settled={table.settled} moves={moves} advice={advice} onPlay={table.play} />
              {table.closed && <GameOver match={match} names={names} finished={isFinished(match)} onNext={table.nextOne} />}
            </div>
            <Keys
              throwing={throwingOf(table)}
              state={stateOf(table)}
              mayUndo={table.mayUndo}
              mayAsk={mayAsk}
              asked={advice !== null}
              onThrow={table.throwNow}
              onUndo={table.takeBack}
              onAsk={table.ask}
            />
          </div>
        )}
        {screen === 'bill' && <Bill match={match} names={names} face={face} watchers={table.watchers} record={table.record} onAgain={() => table.sit(false)} onLeave={table.leave} />}
      </div>
    </>
  );
}

export function TawlaRules(): React.ReactElement {
  return (
    <>
      <HowTo kinds={['mahbouseh', 'franjieh']} />
      <ul className="list-disc space-y-1.5 ps-5">
        <li>كل طرف بيرمي زهر واحد، والأكبر بيبدا. وبعدها يلي بيربح الدور بيبدا الدور التاني.</li>
        <li>بالمحبوسة الـ 15 حجر بيبدوا من خانة وحدة. بالفرنجية 2 عالـ 24، و5 عالـ 13، و3 عالـ 8، و5 عالـ 6.</li>
        <li>حجرين للخصم على خانة بيسكّروها. وبالمحبوسة حتى الحجر الواحد يلي حابس حجر تحتو بيسكّرها.</li>
        <li>الزهرين بينلعبوا التنين إذا في مجال، وإذا ما بيمشي غير واحد فالأكبر. وإذا ما في مطرح بيروح الدور.</li>
        <li>بالمحبوسة إذا انمسك آخر حجر عخانة البداية خلص الدور فوراً، وبينحسب بكاستين.</li>
        <li>بالفرنجية الحجر المضروب لازم يدخل قبل أي حركة تانية.</li>
        <li>ما بيطلع ولا حجر لبرّا وفي حجر محبوس بالبيت. والزهر الأكبر من أبعد خانة بيطالع الحجر الأبعد.</li>
        <li>المارس: ربح الدور قبل ما يطلع للخصم ولا حجر، وبينحسب بكاستين.</li>
        <li>لمسة تانية على نفس الحجر بتلعبو بالزهر الأكبر، والسحب بالإصبع أو بالماوس ماشي كمان.</li>
      </ul>
    </>
  );
}
