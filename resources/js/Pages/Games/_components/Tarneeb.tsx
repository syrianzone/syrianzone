import React, { useEffect, useMemo, useRef, useState } from 'react';
import { SUIT_NAME_AR, type Card, type Suit } from '@/Domain/games/cards';
import SuitMark from '@/Domain/games/SuitMark';
import { applyRound, createMatch, isMatchOver, type MatchState } from '../_lib/cardGames/match';
import { power } from '../_lib/cardGames/hand';
import {
  DEFAULT_TARNEEB,
  TARNEEB_HAND,
  TARNEEB_PLAYERS,
  TARNEEB_TEAMS,
  bid,
  chooseTrump as engineChooseTrump,
  createRound,
  isRedeal,
  legalBids,
  legalPlays,
  pass,
  playCard,
  scoreRound,
  teamOf,
  type TarneebRound,
} from '../_lib/tarneeb';
import { actAt } from '../_lib/tarneebLevels';
import { LEVELS, partnerLevel } from '../_lib/levels';
import MatchEnd from './match/MatchEnd';
import Bidding from './table/Bidding';
import DealScores from './table/DealScores';
import Face, { type Mood } from './table/Face';
import { CardGhost, SEAT_POSITIONS, TableHand, TableSeat } from './table/TableParts';
import ModeSwitch from './table/ModeSwitch';
import GuideSteps from './start/GuideSteps';
import StartGuide from './start/StartGuide';
import TableMenu from './table/TableMenu';
import TableTrick from './table/TableTrick';
import { AUCTION_STEPS, STEPS_41 } from './table/tarneebSteps';
import TrickBar from './table/TrickBar';
import TrumpPicker from './table/TrumpPicker';
import WinBurst from './table/WinBurst';
import { BOLD, matchTalk, tarneebTalk } from '../_lib/banter';
import { bidMoment } from '../_lib/gameSounds';
import { slapsTrump } from '../_lib/slaps';
import { TABLE_NAMES, bothNames } from '../_lib/cast';
import { describeTarneeb } from '../_lib/describeTarneeb';
import { useShownTrick } from '../_lib/useShownTrick';
import { useSoundOn } from '../_lib/useSoundOn';
import { useStart } from '../_lib/useStart';
import { points } from '../_lib/points';
import { useBanter, useImpatience } from '../_lib/useBanter';
import { useFocusRescue } from '../_lib/useFocusRescue';
import { useHandPlay } from '../_lib/useHandPlay';
import { useLargeCards } from '../_lib/useLargeCards';
import { useMatchRecord } from '../_lib/useMatchRecord';
import { cn } from '@/Lib/utils';

/** Seat 0 is the player; 1 on the right, 2 opposite (the partner), 3 on the left: a turn passes to the right. */
const HUMAN = 0;
const PARTNER = 2;
/** "of X", with the second person for the player ("من أنت" is wrong). */
const from = (seat: number): string => (seat === HUMAN ? 'منك' : `من ${TABLE_NAMES[seat]}`);
/** Black and red take turns, so two suits never run into each other in the hand. */
const SUIT_ORDER: Record<Suit, number> = { S: 0, H: 1, C: 2, D: 3 };
const SUITS: Suit[] = ['S', 'H', 'C', 'D'];
/** How long an AI seat "thinks" before acting, so the table is followable. */
const AI_DELAY = 750;

const createFreshMatch = () =>
  createMatch({ players: TARNEEB_PLAYERS, units: TARNEEB_TEAMS, target: DEFAULT_TARNEEB.target });

/** The two players across from the reader's side. */
const RIVALS = bothNames(TABLE_NAMES[1], TABLE_NAMES[3]);

/** The auction game, as the online tables play it. `menu` is a choice for the options. */
export default function Tarneeb({ menu }: { menu?: React.ReactNode }) {
  const [match, setMatch] = useState<MatchState | null>(null);
  const [round, setRound] = useState<TarneebRound | null>(null);
  const [record, finish] = useMatchRecord('tarneeb');
  /** A finished trick stays on the table for a moment; nobody plays until it is gone. */
  const trick = useShownTrick(round?.trick ?? [], round?.history.at(-1) ?? null);
  const [large, toggleLarge] = useLargeCards();

  /** The live region's text, and the round it was worked out against. */
  const [announcement, setAnnouncement] = useState('');
  const { line, lastWord, say } = useBanter();
  const announced = useRef<TarneebRound | null>(null);
  const recorded = useRef<MatchState | null>(null);

  const start = useStart('tarneeb', 'tarneeb-auction');
  const { held, level } = start;

  // Dealt once the guide is closed.
  useEffect(() => {
    if (held) return;
    const fresh = createFreshMatch();
    setMatch(fresh);
    setRound(createRound(DEFAULT_TARNEEB, fresh.dealer));
  }, [held]);

  // One effect drives the whole table: the next AI seat acts after a beat.
  useEffect(() => {
    if (!round || !trick.clear || round.phase === 'complete') return;
    const seat = round.turn;
    if (seat === null || seat === HUMAN) return;
    const timer = window.setTimeout(() => {
      const next = actAt(seat === PARTNER ? partnerLevel(level) : level, round, seat);
      setRound((current) => (current === round ? next : current));
    }, AI_DELAY);
    return () => window.clearTimeout(timer);
  }, [round, level, trick.clear]);

  useEffect(() => {
    if (!round) return;
    const text = describeTarneeb(announced.current, round);
    say(tarneebTalk(announced.current, round));
    announced.current = round;
    if (text) setAnnouncement(text);
  }, [round, say]);

  useEffect(() => {
    if (!match || !isMatchOver(match) || recorded.current === match) return;
    recorded.current = match;
    say(matchTalk(match.winner, true), true);
    finish(match.winner === teamOf(HUMAN) ? 'win' : 'loss');
  }, [match, say, finish]);

  // A round counts as soon as its last trick has left the table.
  const settled = useRef<TarneebRound | null>(null);
  useEffect(() => {
    if (round?.phase !== 'complete' || !trick.clear || settled.current === round) return;
    settled.current = round;
    setMatch((current) => current && applyRound(current, isRedeal(round) ? [0, 0] : scoreRound(round)));
  }, [round, trick.clear]);
  useImpatience(round?.turn === HUMAN && trick.clear, say);

  const hand = useMemo(() => {
    if (!round) return [];
    return round.hands[HUMAN].toSorted(
      (a, b) => SUIT_ORDER[a.suit] - SUIT_ORDER[b.suit] || power(b) - power(a),
    );
  }, [round]);

  const said = round?.auction.actions.at(-1);
  useSoundOn(round?.auction.actions.length, said && 'pass' in said ? 'pass' : 'bid', bidMoment(said, BOLD));
  useSoundOn(round?.trump, 'named');
  useSoundOn(match && isMatchOver(match) && match.winner !== teamOf(HUMAN), 'loss');

  const canPlay = round?.phase === 'playing' && round.turn === HUMAN && trick.clear;
  const { legalIds, selected, drag, ghostRef, startDrag, tapCard, departure } = useHandPlay(
    round && canPlay ? legalPlays(round, HUMAN) : [],
    (card) => setRound((current) => (current ? playCard(current, HUMAN, card) : current)),
  );
  // Every move unmounts the focused control (a played card, the bid buttons);
  // this puts focus back on the table instead of <body>.
  const tableRef = useFocusRescue<HTMLDivElement>(['.sz-tbl__actions', '.sz-tbl__hand']);

  const guide = (
    <StartGuide start={start} steps={AUCTION_STEPS}>
      {menu}
    </StartGuide>
  );
  if (!match || !round) {
    return (
      <div ref={tableRef} className="flex h-full select-none flex-col">
        {guide}
        <div className="py-16 text-center text-sm text-muted-foreground">{!start.open && 'جاري التوزيع…'}</div>
      </div>
    );
  }

  const humanTurn = round.turn === HUMAN;
  const placeBid = (value: number) => setRound((current) => (current ? bid(current, HUMAN, value) : current));
  const doPass = () => setRound((current) => (current ? pass(current, HUMAN) : current));
  const nameTrump = (suit: Suit) =>
    setRound((current) => (current ? engineChooseTrump(current, HUMAN, suit) : current));

  const nextRound = () => {
    if (round.phase === 'complete') setRound(createRound(DEFAULT_TARNEEB, match.dealer));
  };
  const newGame = () => {
    const fresh = createFreshMatch();
    recorded.current = null;
    setMatch(fresh);
    setRound(createRound(DEFAULT_TARNEEB, fresh.dealer));
  };

  const cardAt = (seat: number) => trick.plays.find((play) => play.seat === seat)?.card;

  const you = teamOf(HUMAN);
  const them = you === 0 ? 1 : 0;
  const declTeam = round.declarer !== null ? teamOf(round.declarer) : null;
  const declTricks = declTeam !== null ? round.tricks[declTeam] : 0;
  const made = declTeam !== null && declTricks >= (round.auction.highBid ?? 0);
  const swept = declTricks >= TARNEEB_HAND;
  const roundPoints = round.phase === 'complete' && !isRedeal(round) ? scoreRound(round) : null;
  const bidding = round.phase === 'bidding' || round.phase === 'trump';
  /** What a seat last said in the auction; afterwards, only what the bidder has to make. */
  const seatNote = (seat: number): React.ReactNode => {
    if (!bidding) return round.declarer === seat ? round.auction.highBid : undefined;
    const last = round.auction.actions.findLast((action) => action.seat === seat);
    if (!last) return undefined;
    return 'pass' in last ? 'باس' : last.value;
  };
  const choosing = trick.clear && round.phase !== 'playing';
  const over = round.phase === 'complete' && trick.clear;
  /** Null until the match is over. */
  const matchWon = over && isMatchOver(match) ? match.winner === you : null;
  /** The round went to the player's side: the bid held, or the others' fell. */
  const won = over && roundPoints !== null && roundPoints[you] > 0;
  const moodOf = (seat: number): Mood => {
    if (line?.seat === seat) return line.sour ? 'sad' : 'happy';
    if (over && roundPoints) return roundPoints[teamOf(seat)] > 0 ? 'happy' : 'sad';
    return trick.winner === seat ? 'happy' : 'calm';
  };

  return (
    <div ref={tableRef} className="flex h-full select-none flex-col">
      {guide}
      {/* One persistent polite region for everything the other seats do. */}
      <div role="status" className="sr-only">{announcement}</div>
      <TableMenu
        scores={[
          { label: 'لنا', value: points(match.scores[you]), ours: true },
          { label: 'لهم', value: points(match.scores[them]) },
          { label: 'الهدف', value: match.options.target },
          { label: 'الدست', value: over ? match.round : match.round + 1 },
        ]}
        stats={record.stats}
        large={large}
        onLarge={toggleLarge}
        onNew={newGame}
      >
        {menu}
        <ModeSwitch label="الصعوبة" options={LEVELS} value={level} onChange={start.setLevel} />
      </TableMenu>

      <TrickBar
        ours={{ label: 'لنا', score: match.scores[you], tricks: round.tricks[you] }}
        theirs={{ label: 'لهم', score: match.scores[them], tricks: round.tricks[them] }}
        contract={
          round.declarer !== null && round.auction.highBid !== null
            ? { value: round.auction.highBid, ours: declTeam === you, suit: round.trump, from: from(round.declarer) }
            : null
        }
      />

      <div className="sz-tbl" dir="ltr">
        <div className={cn('sz-tbl__stage', over && 'sz-tbl__stage--open', over && hand.length === 0 && 'sz-tbl__stage--bare')}>
          {round.trump && (
            <div key={round.trump} className="sz-tbl__emblem">
              <SuitMark suit={round.trump} />
              <span className="sr-only">الطرنيب {SUIT_NAME_AR[round.trump]}</span>
            </div>
          )}

          {[2, 1, 3].map((seat) => (
            <TableSeat
              key={seat}
              position={SEAT_POSITIONS[seat]}
              name={
                <>
                  {TABLE_NAMES[seat]}
                  {seat === 2 && <span className="sr-only">، شريكك</span>}
                </>
              }
              avatar={<Face seat={seat} mood={moodOf(seat)} />}
              ours={teamOf(seat) === you}
              says={matchWon === null && line?.seat === seat ? line : undefined}
              count={round.hands[seat].length}
              note={seatNote(seat)}
              noteKey={round.auction.actions.filter((action) => action.seat === seat).length}
              turn={round.turn === seat && trick.clear}
            />
          ))}

          <div className="sz-tbl__centre">
            <TableTrick
              places={[2, 1, 3, HUMAN].map((seat) => ({ position: SEAT_POSITIONS[seat], seatName: TABLE_NAMES[seat], card: cardAt(seat) }))}
              winner={trick.winner === null ? null : SEAT_POSITIONS[trick.winner]}
              sweeping={trick.sweeping}
              large={large}
              slapped={slapsTrump(round.trump, trick.plays[0]?.card.suit, round.history.length)}
              taken={trick.winner !== null && teamOf(trick.winner) === you ? round.tricks[you] : 0}
              departure={departure}
            />
          </div>

          <div
            className={cn('sz-tbl__actions', choosing && 'sz-tbl__actions--centre')}
            data-focus-group="actions"
            dir="rtl"
          >
            {!trick.clear ? (
              !trick.sweeping && <button type="button" onClick={trick.skip} aria-label="كمّل" className="sz-tbl__skip" />
            ) : round.phase === 'bidding' ? (
              <Bidding
                high={round.auction.highBid}
                options={humanTurn ? legalBids(round) : null}
                waiting={`دور ${TABLE_NAMES[round.turn ?? 0]}…`}
                onBid={placeBid}
                onPass={doPass}
              />
            ) : round.phase === 'trump' ? (
              round.declarer === HUMAN ? (
                <TrumpPicker onPick={nameTrump} />
              ) : (
                <p>الطرنيب عند {TABLE_NAMES[round.declarer ?? 0]}…</p>
              )
            ) : round.phase === 'playing' ? (
              <p>{humanTurn ? 'دورك — نزّل ورقة' : `دور ${TABLE_NAMES[round.turn ?? 0]}…`}</p>
            ) : matchWon !== null ? (
              <MatchEnd
                title={matchWon ? 'فزتم بالمباراة!' : 'خسرتم المباراة'}
                record={record}
                line={lastWord}
                mark={<SuitMark suit={round.trump ?? 'S'} />}
                onAgain={newGame}
                result={{
                  slug: 'tarneeb',
                  won: matchWon,
                  headline: matchWon ? `غلبنا ${RIVALS}!` : `غلبونا ${RIVALS}`,
                  sides: [
                    { name: `أنا و${TABLE_NAMES[2]}`, total: points(match.scores[you]), faces: [2], mine: true },
                    { name: RIVALS, total: points(match.scores[them]), faces: [1, 3] },
                  ],
                  question: matchWon ? 'مين بيغلبهن؟' : 'مين بياخد بتارنا؟',
                }}
              >
                <DealScores
                  rows={[
                    { name: 'لنا', brought: null, total: match.scores[you] },
                    { name: 'لهم', brought: null, total: match.scores[them] },
                  ]}
                />
              </MatchEnd>
            ) : (
              <div className="sz-tbl__result">
                <p className="sz-tbl__result-title">
                  {isRedeal(round) ? 'الكل باس' : made ? 'نجح الطلب' : 'فشل الطلب'}
                </p>
                <p>
                  {isRedeal(round) ? (
                    'إعادة التوزيع'
                  ) : (
                    <>
                      {round.declarer === HUMAN ? 'طلبك' : `طلب ${TABLE_NAMES[round.declarer ?? 0]}`} {round.auction.highBid}، والأكلات {declTricks}
                      {swept && ' · كبوت!'}
                    </>
                  )}
                </p>
                {roundPoints && (
                  <DealScores
                    rows={[
                      { name: 'لنا', brought: roundPoints[you], total: match.scores[you] },
                      { name: 'لهم', brought: roundPoints[them], total: match.scores[them] },
                    ]}
                  />
                )}
                <button type="button" onClick={nextRound} className="sz-tbl__go">
                  الدست الجاي
                </button>
              </div>
            )}
          </div>

          {won && <WinBurst marks={SUITS.map((suit) => <SuitMark key={suit} suit={suit} />)} />}

          <TableHand
            cards={hand}
            large={large}
            legalIds={legalIds}
            selected={selected}
            onPress={startDrag}
            onTap={tapCard}
          />
        </div>
      </div>

      {drag && <CardGhost drag={drag} ghostRef={ghostRef} large={large} />}
    </div>
  );
}

export function TarneebRules() {
  return (
    <>
      <h3 className="text-base font-bold">سوري 41</h3>
      <GuideSteps steps={STEPS_41} />
      <ul className="list-disc space-y-1 ps-5">
        <li>أربعة لاعبين، وشريكك قبالك. يمشي الدور إلى اليمين، ولكل لاعب 13 ورقة.</li>
        <li>
          تُكشف آخر ورقة من أوراق الموزّع: إن كانت كبة فالطرنيب ديناري، وإن كانت ديناري فالطرنيب كبة، وكذلك البستوني
          والسباتي. وتبقى الورقة معه.
        </li>
        <li>كل لاعب يقول مرة واحدة عدد الأكلات التي سيأخذها وحده، من 3 إلى 13، ولا يوجد باس.</li>
        <li>أول من طلب يبدأ اللعب، ويجب اتباع اللون؛ وإن لم يكن معك فيجوز أن تلعب أي ورقة.</li>
        <li>من يأخذ طلبه أو أكثر يربح قيمته، ومن يقصّر يخسرها. والطلب من 5 وما فوق يُحسب مرتين.</li>
        <li>لكل لاعب نقاطه، ويفوز الفريق حين يصل أحد الشريكين إلى 41 والآخر فوق الصفر.</li>
      </ul>
      <h3 className="text-base font-bold">طرنيب المزايدة، والطاولات الأونلاين</h3>
      <GuideSteps steps={AUCTION_STEPS} />
      <ul className="list-disc space-y-1 ps-5">
        <li>أربعة لاعبين في فريقين، وشريكك قبالك. يمشي الدور إلى اليمين.</li>
        <li>تُوزَّع الأوراق كلها، 13 ورقة لكل لاعب.</li>
        <li>
          الطلب من 7 إلى 13، وكل طلب أعلى من الذي قبله. إن لم ترغب بالطلب فقل «باس»، ومن يفز
          بالطلب يختار الطرنيب.
        </li>
        <li>يبدأ الطالب باللعب، ويجب أن تتبع اللون إن كان معك؛ وإن لم يكن معك فيجوز أن تلعب أي ورقة.</li>
        <li>الطرنيب يأكل أي ورقة، وإن لم يُلعَب طرنيب تأكل أعلى ورقة من اللون المطلوب.</li>
        <li>إن أكل فريق الطالب ما طلبه أو أكثر سجّل عدد ما أكل. وإن قصّر خسر قيمة طلبه، وسجّل الخصوم عدد ما أكلوا.</li>
        <li>
          الكبوت: من يطلب 13 ويأخذها كلها سجّل 26، وإن فشل خسر 16 وسجّل الخصوم ضعف أكلاتهم. وأي فريق
          يأخذ الأكلات الثلاث عشرة على طلب أقل يسجّل 16.
        </li>
        <li>أول فريق يبلغ 41 نقطة يفوز بالمباراة.</li>
        <li>
          أونلاين: افتح طاولة وادعُ أصحابك برابطها، والمقاعد الفارغة يلعبها الحاسوب. لكل حركة 30 ثانية، ومن ينفد وقته يلعب
          عنه الحاسوب حتى يعود. تُحتسب الطاولة في التصنيف حين يجلس لاعبان على الأقل في فريقين مختلفين.
        </li>
      </ul>
    </>
  );
}
