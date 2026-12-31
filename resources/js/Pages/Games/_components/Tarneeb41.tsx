import React, { useEffect, useMemo, useRef, useState } from 'react';
import { SUIT_NAME_AR, type Card, type Suit } from '@/Domain/games/cards';
import SuitMark from '@/Domain/games/SuitMark';
import { cn } from '@/Lib/utils';
import { BOLD_41, matchTalk, talk41 } from '../_lib/banter';
import { bidMoment } from '../_lib/gameSounds';
import { slapsTrump } from '../_lib/slaps';
import { power } from '../_lib/cardGames/hand';
import { TABLE_NAMES, bothNames } from '../_lib/cast';
import { describeTarneeb } from '../_lib/describeTarneeb';
import { points } from '../_lib/points';
import { TARNEEB_TEAMS, legalBids, legalPlays, playCard, teamOf, type TarneebRound } from '../_lib/tarneeb';
import {
  DOUBLE_FROM,
  TARGET_41,
  applyRound41,
  bid41,
  bidOf,
  createMatch41,
  createRound41,
  score41,
  tricksOf,
  type Match41,
} from '../_lib/tarneeb41';
import { actAt } from '../_lib/tarneebLevels';
import { LEVELS, partnerLevel } from '../_lib/levels';
import { useBanter, useImpatience } from '../_lib/useBanter';
import { useFocusRescue } from '../_lib/useFocusRescue';
import { useHandPlay } from '../_lib/useHandPlay';
import { useLargeCards } from '../_lib/useLargeCards';
import { useMatchRecord } from '../_lib/useMatchRecord';
import { useShownTrick } from '../_lib/useShownTrick';
import { useSoundOn } from '../_lib/useSoundOn';
import { useStart } from '../_lib/useStart';
import MatchEnd from './match/MatchEnd';
import type { GameResult } from './match/ResultCard';
import BidBar from './table/BidBar';
import BidKeys from './table/BidKeys';
import BidRing from './table/BidRing';
import DealScores from './table/DealScores';
import FlipCard, { FLIP_MS } from './table/FlipCard';
import Face, { type Mood } from './table/Face';
import ModeSwitch from './table/ModeSwitch';
import TableMenu from './table/TableMenu';
import { CardGhost, SEAT_POSITIONS, TableHand, TableSeat } from './table/TableParts';
import TableTrick from './table/TableTrick';
import { STEPS_41 } from './table/tarneebSteps';
import StartGuide from './start/StartGuide';
import To41 from './table/To41';
import WinBurst from './table/WinBurst';
import './table/bids.css';

/** Seat 0 is the player; 1 on the right, 2 opposite (the partner), 3 on the left: a turn passes to the right. */
const HUMAN = 0;
const PARTNER = 2;
/** Black and red take turns, so two suits never run into each other in the hand. */
const SUITS: Suit[] = ['S', 'H', 'C', 'D'];
/** How long a computer player "thinks" before acting, so the table is followable. */
const AI_DELAY = 750;
const RIVALS = bothNames(TABLE_NAMES[1], TABLE_NAMES[3]);

/** The match as the reader tells it to a friend. */
function resultOf(match: Match41): Omit<GameResult, 'streak'> {
  const won = match.winner === teamOf(HUMAN);
  return {
    slug: 'tarneeb',
    won,
    headline: won ? `غلبنا ${RIVALS}!` : `غلبونا ${RIVALS}`,
    // Partners stand together.
    sides: TARNEEB_TEAMS.flat().map((seat) => ({
      name: seat === HUMAN ? 'أنا' : TABLE_NAMES[seat],
      total: points(match.scores[seat]),
      faces: seat === HUMAN ? [] : [seat],
      mine: seat === HUMAN,
      won: match.winner === teamOf(seat),
    })),
    question: won ? 'مين بيغلبنا؟' : 'مين بياخد بتارنا؟',
  };
}

/** طرنيب 41 against the computer: a bid each, a trump named by the flipped card, a score each. `menu` is a choice for the options. */
export default function Tarneeb41({ menu }: { menu?: React.ReactNode }): React.ReactElement {
  const [match, setMatch] = useState<Match41>(createMatch41);
  const [round, setRound] = useState<TarneebRound | null>(null);
  const [record, finish] = useMatchRecord('tarneeb');
  const [large, toggleLarge] = useLargeCards();
  const trick = useShownTrick(round?.trick ?? [], round?.history.at(-1) ?? null);
  const { line, lastWord, say } = useBanter();
  /** The live region's text, and the round it was worked out against. */
  const [announcement, setAnnouncement] = useState('');
  const announced = useRef<TarneebRound | null>(null);
  const settled = useRef<TarneebRound | null>(null);
  /** The flipped card everybody has seen: nobody speaks before that. Every deal makes new cards. */
  const [seen, setSeen] = useState<Card>();
  const flipped = round?.flipped;
  const flipping = flipped !== seen;
  const start = useStart('tarneeb', 'tarneeb-41');
  const { held, level } = start;

  // The cards are shuffled on the reader's device, never on the server, and dealt once the guide is closed.
  useEffect(() => {
    if (!held) setRound(createRound41());
  }, [held]);

  useEffect(() => {
    const timer = window.setTimeout(() => setSeen(flipped), FLIP_MS);
    return () => window.clearTimeout(timer);
  }, [flipped]);

  useEffect(() => {
    if (!round || flipping || !trick.clear || round.turn === null || round.turn === HUMAN) return;
    const seat = round.turn;
    const timer = window.setTimeout(() => {
      const next = actAt(seat === PARTNER ? partnerLevel(level) : level, round, seat);
      setRound((current) => (current === round ? next : current));
    }, AI_DELAY);
    return () => window.clearTimeout(timer);
  }, [round, level, flipping, trick.clear]);

  useEffect(() => {
    if (!round) return;
    const text = describeTarneeb(announced.current, round);
    say(talk41(announced.current, round));
    announced.current = round;
    if (text) setAnnouncement(text);
  }, [round, say]);

  // A round counts as soon as its last trick has left the table.
  useEffect(() => {
    if (round?.phase !== 'complete' || !trick.clear || settled.current === round) return;
    settled.current = round;
    const next = applyRound41(match, score41(round));
    setMatch(next);
    if (next.winner === null) return;
    say(matchTalk(next.winner, true), true);
    finish(next.winner === teamOf(HUMAN) ? 'win' : 'loss');
  }, [round, trick.clear, match, say, finish]);

  const myTurn = round?.turn === HUMAN && trick.clear && !flipping;
  useImpatience(myTurn, say);
  useSoundOn(round?.auction.actions.length, 'bid', bidMoment(round?.auction.actions.at(-1), BOLD_41));
  useSoundOn(match.winner !== null && match.winner !== teamOf(HUMAN), 'loss');

  const hand = useMemo(
    () => (round?.hands[HUMAN] ?? []).toSorted((a, b) => SUITS.indexOf(a.suit) - SUITS.indexOf(b.suit) || power(b) - power(a)),
    [round],
  );
  const { legalIds, selected, drag, ghostRef, startDrag, tapCard, departure } = useHandPlay(
    round && myTurn ? legalPlays(round, HUMAN) : [],
    (card) => setRound((current) => current && playCard(current, HUMAN, card)),
  );
  // Every move unmounts the focused control; this puts focus back on the table instead of <body>.
  const tableRef = useFocusRescue<HTMLDivElement>(['.sz-tbl__actions', '.sz-tbl__hand']);

  const guide = (
    <StartGuide start={start} steps={STEPS_41}>
      {menu}
    </StartGuide>
  );
  if (!round) {
    return (
      <div ref={tableRef} className="flex h-full select-none flex-col">
        {guide}
        <div className="py-16 text-center text-sm text-muted-foreground">{!start.open && 'جاري التوزيع…'}</div>
      </div>
    );
  }

  const newGame = () => {
    setMatch(createMatch41());
    setRound(createRound41());
  };

  const bids = TABLE_NAMES.map((_, seat) => bidOf(round, seat));
  const taken = TABLE_NAMES.map((_, seat) => tricksOf(round, seat));
  const over = round.phase === 'complete' && trick.clear;
  const earned = over ? score41(round) : null;
  const matchOver = over && match.winner !== null;
  const mine = bids[HUMAN] ?? 0;
  const made = taken[HUMAN] >= mine;
  /** A burst is for a big bid or the match, not for every three tricks. */
  const party = matchOver ? match.winner === teamOf(HUMAN) : over && made && mine >= DOUBLE_FROM;
  const bidding = round.phase === 'bidding';

  const moodOf = (seat: number): Mood => {
    if (line?.seat === seat) return line.sour ? 'sad' : 'happy';
    if (matchOver) return match.winner === teamOf(seat) ? 'happy' : 'sad';
    if (earned) return earned[seat] > 0 ? 'happy' : 'sad';
    return trick.winner === seat ? 'happy' : 'calm';
  };

  /** A seat's number while the bids go round, then how far along it is. */
  const seatNote = (seat: number): React.ReactNode => {
    if (over || bids[seat] === null) return undefined;
    return bidding ? bids[seat] : <bdi dir="ltr">{`${taken[seat]}/${bids[seat]}`}</bdi>;
  };

  const rows = TARNEEB_TEAMS.flat().map((seat) => ({
    name: TABLE_NAMES[seat],
    took: matchOver ? undefined : `${taken[seat]}/${bids[seat]}`,
    brought: matchOver || !earned ? null : earned[seat],
    total: match.scores[seat],
  }));

  return (
    <div ref={tableRef} className="flex h-full select-none flex-col">
      {guide}
      {/* One persistent polite region for everything the other seats do. */}
      <div role="status" className="sr-only">
        {announcement}
      </div>
      <TableMenu
        scores={[
          ...TARNEEB_TEAMS.flat().map((seat) => ({ label: TABLE_NAMES[seat], value: points(match.scores[seat]), ours: teamOf(seat) === teamOf(HUMAN) })),
          { label: 'الهدف', value: TARGET_41 },
        ]}
        stats={record.stats}
        large={large}
        onLarge={toggleLarge}
        onNew={newGame}
      >
        {menu}
        <ModeSwitch label="الصعوبة" options={LEVELS} value={level} onChange={start.setLevel} />
      </TableMenu>

      <BidBar
        score={match.scores[HUMAN]}
        bid={bids[HUMAN]}
        taken={taken[HUMAN]}
        gone={round.history.length - taken[HUMAN]}
        said={bids.reduce<number>((sum, bid) => sum + (bid ?? 0), 0)}
        trump={flipping ? null : round.trump}
      />

      <div className="sz-tbl" dir="ltr">
        <div className={cn('sz-tbl__stage', over && 'sz-tbl__stage--open sz-tbl__stage--bare')}>
          {round.trump && !flipping && (
            <div key={round.trump} className="sz-tbl__emblem">
              <SuitMark suit={round.trump} />
              <span className="sr-only">الطرنيب {SUIT_NAME_AR[round.trump]}</span>
            </div>
          )}

          {[PARTNER, 1, 3].map((seat) => {
            const bid = bids[seat];
            return (
              <TableSeat
                key={seat}
                position={SEAT_POSITIONS[seat]}
                name={
                  <>
                    {TABLE_NAMES[seat]}
                    {seat === PARTNER && <span className="sr-only">، شريكك</span>}
                  </>
                }
                total={matchOver ? undefined : <To41 score={match.scores[seat]} />}
                avatar={<Face seat={seat} mood={moodOf(seat)} />}
                ours={seat === PARTNER}
                ring={bid !== null && !over && <BidRing bid={bid} taken={taken[seat]} />}
                says={!matchOver && line?.seat === seat ? line : undefined}
                count={round.hands[seat].length}
                note={seatNote(seat)}
                noteKey={`${bids[seat]}${taken[seat]}`}
                turn={round.turn === seat && trick.clear && !flipping}
              />
            );
          })}

          <div className="sz-tbl__centre">
            <TableTrick
              places={[PARTNER, 1, 3, HUMAN].map((seat) => ({
                position: SEAT_POSITIONS[seat],
                seatName: TABLE_NAMES[seat],
                card: trick.plays.find((played) => played.seat === seat)?.card,
              }))}
              winner={trick.winner === null ? null : SEAT_POSITIONS[trick.winner]}
              sweeping={trick.sweeping}
              large={large}
              slapped={slapsTrump(round.trump, trick.plays[0]?.card.suit, round.history.length)}
              taken={trick.winner !== null && teamOf(trick.winner) === teamOf(HUMAN) ? round.tricks[teamOf(HUMAN)] : 0}
              departure={departure}
            />
          </div>

          {flipping && flipped && round.trump && (
            <FlipCard key={flipped.id} card={flipped} trump={round.trump} from={SEAT_POSITIONS[round.dealer]} />
          )}

          <div className={cn('sz-tbl__actions', (bidding || over) && 'sz-tbl__actions--centre')} data-focus-group="actions" dir="rtl">
            {flipping ? null : !trick.clear ? (
              !trick.sweeping && <button type="button" onClick={trick.skip} aria-label="كمّل" className="sz-tbl__skip" />
            ) : matchOver ? (
              <MatchEnd
                title={match.winner === teamOf(HUMAN) ? 'فزتم بالمباراة!' : 'خسرتم المباراة'}
                record={record}
                line={lastWord}
                mark={<SuitMark suit={round.trump ?? 'S'} />}
                onAgain={newGame}
                result={resultOf(match)}
              >
                <DealScores rows={rows} pairs />
              </MatchEnd>
            ) : over ? (
              <div className="sz-tbl__result">
                <p className="sz-tbl__result-title">{made ? 'نجح طلبك' : 'فشل طلبك'}</p>
                <DealScores rows={rows} pairs />
                <button type="button" onClick={() => setRound(createRound41(match.dealer))} className="sz-tbl__go">
                  الدست الجاي
                </button>
              </div>
            ) : round.turn !== HUMAN ? (
              <p>دور {TABLE_NAMES[round.turn ?? 0]}…</p>
            ) : bidding ? (
              <BidKeys options={legalBids(round)} onBid={(value) => setRound((current) => current && bid41(current, HUMAN, value))} />
            ) : (
              <p>دورك — نزّل ورقة</p>
            )}
          </div>

          {party && <WinBurst marks={SUITS.map((suit) => <SuitMark key={suit} suit={suit} />)} />}

          <TableHand cards={hand} large={large} legalIds={legalIds} selected={selected} onPress={startDrag} onTap={tapCard} />
        </div>
      </div>

      {drag && <CardGhost drag={drag} ghostRef={ghostRef} large={large} />}
    </div>
  );
}
