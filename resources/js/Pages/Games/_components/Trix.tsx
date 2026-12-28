import React, { useEffect, useMemo, useRef, useState } from 'react';
import { cardName, type Card, type Suit } from '@/Domain/games/cards';
import SuitMark from '@/Domain/games/SuitMark';
import { power } from '../_lib/cardGames/hand';
import { matchTalk, trixTalk } from '../_lib/banter';
import { DOUBLING_TEXT, cardOf, doubleQuestion, doublesText } from '../_lib/cardOnline';
import { slapsFeared } from '../_lib/slaps';
import { TABLE_NAMES, bothNames, toName } from '../_lib/cast';
import {
  CONTRACTS,
  CONTRACT_INFO,
  TRIX_PLAYERS,
  TRIX_POSITION,
  beginDeal,
  chooseContract,
  createGame,
  doublable,
  doubleCards,
  finishDeal,
  kingOf,
  legalPlays,
  pass,
  playCard,
  scoreDeal,
  standings,
  type Contract,
  type TrixDeal,
  type TrixGame,
} from '../_lib/trix';
import { chooseContractFor, choosePlay, doubleForComputers } from '../_lib/trixAi';
import MatchEnd from './match/MatchEnd';
import type { GameResult } from './match/ResultCard';
import ContractBar from './table/ContractBar';
import ContractMark from './table/ContractMark';
import ContractPicker from './table/ContractPicker';
import Crowning, { CROWNING_MS, SeatFace } from './table/Kingdom';
import DealScores from './table/DealScores';
import { DoublePanel, DoubleReveal, OpenDoubles, SettledDoubles } from './table/Doubling';
import Lanes from './table/Lanes';
import Face, { type Mood } from './table/Face';
import ModeSwitch from './table/ModeSwitch';
import { CardGhost, SEAT_POSITIONS, TableHand, TableSeat } from './table/TableParts';
import TableMenu from './table/TableMenu';
import TableTrick from './table/TableTrick';
import TrixWays from './table/TrixWays';
import WinBurst from './table/WinBurst';
import { readTrixTeams, writeTrixTeams } from '../_lib/trixWay';
import { points as pointsText, signedPoints } from '../_lib/points';
import { useBanter, useImpatience } from '../_lib/useBanter';
import { useDoubling, type Double } from '../_lib/useDoubling';
import { useFocusRescue } from '../_lib/useFocusRescue';
import { useHandPlay } from '../_lib/useHandPlay';
import { useLargeCards } from '../_lib/useLargeCards';
import { useMatchRecord } from '../_lib/useMatchRecord';
import { useShownTrick } from '../_lib/useShownTrick';
import { useSoundOn } from '../_lib/useSoundOn';
import { cn } from '@/Lib/utils';
import './table/trix.css';

/** Seat 0 is the player; 1 right, 2 opposite, 3 left: a turn passes to the right. */
const HUMAN = 0;
/** Black and red take turns, so two suits never run into each other in the hand. */
const SUITS: Suit[] = ['S', 'H', 'C', 'D'];
const AI_DELAY = 700;

const turnOf = (deal: TrixDeal) => (deal.contract === 'trix' ? deal.turn : deal.round.turn);

/** The doubled cards once every seat has said; until then nobody knows of any. */
function doublesOf(deal: TrixDeal | null): Double[] {
  if (!deal || deal.contract === 'trix' || deal.phase === 'doubling') return [];
  return deal.doubled.map(({ seat, card }) => ({ seat, card: cardOf(card), held: deal.round.hands[seat].some(({ id }) => id === card) }));
}

/**
 * What changed at the table since the last state, as one sentence for the
 * polite live region: the contract, the doubled cards, the other seats' cards and passes, who took
 * each trick, who went out, and the player's turn. The player's own moves are
 * not repeated.
 */
function describeTrix(prev: TrixGame | null, next: TrixGame): string {
  const names = TABLE_NAMES;
  const parts: string[] = [];

  if (next.complete) return prev?.complete ? '' : 'انتهت اللعبة';
  if (next.hands && kingOf(next) === HUMAN && !(prev?.hands && kingOf(prev) === HUMAN)) {
    return 'أنت الملك، اختر الطلب';
  }
  if (next.hands && next.remaining.length === CONTRACTS.length && !prev?.hands) return `مملكة ${names[kingOf(next)]}`;

  const deal = next.deal;
  if (!deal) return '';
  // The contracts of a kingdom are distinct, so kingdom + contract names a deal.
  const same = prev?.deal && prev.kingdom === next.kingdom && prev.deal.contract === deal.contract ? prev.deal : null;
  if (!same) parts.push(`الطلب ${CONTRACT_INFO[deal.contract].name}، الملك ${names[kingOf(next)]}`);

  if (deal.contract === 'trix') {
    const before = same?.contract === 'trix' ? same : null;
    if (before) {
      const mover = before.turn;
      if (mover !== HUMAN) {
        const laid = SUITS.flatMap((suit) =>
          (deal.layout.laid[suit] ?? []).slice((before.layout.laid[suit] ?? []).length).map((power) => ({ suit, power })),
        );
        if (laid.length > 0) {
          for (const { suit, power } of laid) {
            parts.push(`${names[mover]}: ${cardName({ suit, rank: power === 14 ? 1 : power })}`);
          }
        } else if (deal.turn !== before.turn) {
          parts.push(`${names[mover]} باس`);
        }
      }
      for (const seat of deal.out.slice(before.out.length)) {
        parts.push(seat === HUMAN ? 'أنهيتَ أوراقك' : `انتهت أوراق ${names[seat]}`);
      }
    }
  } else {
    const before = same && same.contract !== 'trix' ? same.round : null;
    const plays = (round: typeof deal.round) => [...round.history.flatMap((t) => t.plays), ...round.trick];
    for (const play of plays(deal.round).slice(before ? plays(before).length : 0)) {
      if (play.seat !== HUMAN) parts.push(`${names[play.seat]}: ${cardName(play.card)}`);
    }
    for (const trick of deal.round.history.slice(before?.history.length ?? 0)) {
      parts.push(trick.winner === HUMAN ? 'الأكلة لك' : `الأكلة ل${names[trick.winner]}`);
    }
  }

  const mine = doublable(deal, HUMAN);
  if (mine.length > 0) parts.push(doubleQuestion(mine));
  const said = same?.phase === 'doubling' && deal.phase !== 'doubling';
  if (said) parts.push(doublesText(doublesOf(deal).map(({ seat, card }) => ({ card, name: seat === HUMAN ? null : names[seat] }))));
  if (deal.phase === 'complete' && same?.phase !== 'complete') parts.push('انتهى الطلب');
  if (deal.phase === 'playing' && turnOf(deal) === HUMAN && (!same || said || turnOf(same) !== HUMAN)) parts.push('دورك');
  return parts.join('، ');
}

/** What the table says once twenty deals are over. */
function endTitle(winner: number | null, teams: boolean): string {
  if (winner === null) return 'تعادل';
  if (teams) return winner === 0 ? 'فزتم بالمباراة!' : 'خسرتم المباراة';
  return winner === 0 ? 'فزت!' : `الفوز ${toName(TABLE_NAMES[winner])}`;
}

/** The same match as the reader tells it to a friend. */
function resultOf(winner: number | null, teams: boolean, totals: number[]): Omit<GameResult, 'streak'> {
  const won = winner === 0;
  const rivals = bothNames(TABLE_NAMES[1], TABLE_NAMES[3]);
  const headline = teams
    ? won ? `غلبنا ${rivals}!` : `غلبونا ${rivals}`
    : won ? 'غلبت الطاولة!' : `الفوز ${toName(TABLE_NAMES[winner ?? 0])}`;
  return {
    slug: 'trix',
    won,
    headline: winner === null ? 'تعادل' : headline,
    sides: teams
      ? [
          { name: `أنا و${TABLE_NAMES[2]}`, total: pointsText(totals[0]), faces: [2], mine: true },
          { name: rivals, total: pointsText(totals[1]), faces: [1, 3] },
        ]
      : totals.map((total, seat) => ({
          name: seat === HUMAN ? 'أنا' : TABLE_NAMES[seat],
          total: pointsText(total),
          faces: seat === HUMAN ? [] : [seat],
          mine: seat === HUMAN,
        })),
    question: won ? 'مين بيغلبهن؟' : 'مين بيقدر عليهن؟',
  };
}

export default function Trix() {
  const [game, setGame] = useState<TrixGame | null>(null);
  const [large, toggleLarge] = useLargeCards();
  const deal = game?.deal ?? null;
  /** The running trick of an avoidance contract; a finished one stays for a moment and nobody plays until it is gone. */
  const running = deal && deal.contract !== 'trix' ? deal.round : null;
  const trick = useShownTrick(running?.trick ?? [], running?.history.at(-1) ?? null);
  /** The reader's king or queens, while they may still be doubled. */
  const toDouble = deal ? doublable(deal, HUMAN) : [];
  const doubles = doublesOf(deal);
  const doubling = useDoubling(deal && deal.phase !== 'doubling' ? `${game?.kingdom}${deal.contract}` : null, doubles, false);
  /** The seat that has just passed in التركس, until somebody lays a card. */
  const [passed, setPassed] = useState<number | null>(null);
  const [record, finish] = useMatchRecord('trix');
  const recorded = useRef(false);
  /** The live region's text, and the game state it was worked out against. */
  const [announcement, setAnnouncement] = useState('');
  const { line, lastWord, say } = useBanter();
  const announced = useRef<TrixGame | null>(null);
  /** The first match waits for the reader to say with whom they play. */
  const [asking, setAsking] = useState(false);
  /** The last kingdom whose king was shown to the table: nobody names a contract before that. */
  const [crowned, setCrowned] = useState(-1);
  const crowning = !!game?.hands && game.kingdom > crowned;

  const fresh = (teams: boolean) => {
    recorded.current = false;
    setPassed(null);
    setCrowned(-1);
    setGame(beginDeal(createGame({ teams })));
  };

  const chooseWay = (teams: boolean) => {
    writeTrixTeams(teams);
    fresh(teams);
  };

  useEffect(() => {
    const teams = readTrixTeams();
    if (teams === null) setAsking(true);
    else fresh(teams);
  }, []);

  const kingdom = game?.kingdom ?? 0;
  useEffect(() => {
    if (!crowning) return;
    const timer = window.setTimeout(() => setCrowned(kingdom), CROWNING_MS);
    return () => window.clearTimeout(timer);
  }, [crowning, kingdom]);

  // Record the session once it ends: the player's unit is always index 0.
  useEffect(() => {
    if (!game?.complete || recorded.current) return;
    recorded.current = true;
    const { winner } = standings(game);
    say(matchTalk(winner, game.options.teams), true);
    finish(winner === 0 ? 'win' : 'loss');
  }, [game, say, finish]);

  // One effect drives the table: the next AI seat acts after a beat.
  useEffect(() => {
    if (!game || game.complete || crowning || !trick.clear || doubling.revealing) return;

    // The kingdom holder names the next contract.
    if (game.hands) {
      if (kingOf(game) === HUMAN) return;
      const timer = window.setTimeout(() => {
        setGame((g) => (g && g.hands ? chooseContract(g, chooseContractFor(g.hands, kingOf(g), g.remaining)) : g));
      }, AI_DELAY);
      return () => window.clearTimeout(timer);
    }

    const d = game.deal;
    if (d?.phase === 'doubling' && doublable(d, HUMAN).length === 0) {
      const timer = window.setTimeout(() => setGame((g) => (g === game ? { ...g, deal: doubleForComputers(d) } : g)), AI_DELAY);
      return () => window.clearTimeout(timer);
    }
    if (!d || d.phase !== 'playing') return;
    const seat = d.contract === 'trix' ? d.turn : d.round.turn;
    if (seat === HUMAN) return;
    const timer = window.setTimeout(() => {
      const card = choosePlay(d, seat, game.options);
      setPassed(card ? null : seat);
      setGame((g) => (g === game ? { ...g, deal: card ? playCard(d, seat, card) : pass(d, seat) } : g));
    }, AI_DELAY);
    return () => window.clearTimeout(timer);
  }, [game, crowning, trick.clear, doubling.revealing]);

  // The king sees the hand before naming the contract.
  const hand = useMemo(() => {
    if (!game) return [];
    const { deal } = game;
    const cards = !deal ? (game.hands?.[HUMAN] ?? []) : deal.contract === 'trix' ? deal.hands[HUMAN] : deal.round.hands[HUMAN];
    return cards.toSorted((a, b) => SUITS.indexOf(a.suit) - SUITS.indexOf(b.suit) || power(a) - power(b));
  }, [game]);

  useEffect(() => {
    if (!game) return;
    const text = describeTrix(announced.current, game);
    // The last word on a match is already said.
    if (!game.complete) say(trixTalk(announced.current, game));
    announced.current = game;
    if (text) setAnnouncement(text);
  }, [game, say]);

  const theirTurn = !!deal && deal.phase === 'playing' && turnOf(deal) === HUMAN && trick.clear && !doubling.revealing;
  useImpatience(theirTurn, say);
  useSoundOn(crowning && `${kingdom}`, 'crowned');
  useSoundOn(game?.deal && `${game.kingdom}${game.deal.contract}`, 'named');
  useSoundOn(passed === null ? null : String(passed), 'pass');
  useSoundOn(game?.complete && standings(game).winner !== 0, 'loss');

  const legal = theirTurn ? legalPlays(deal, HUMAN) : [];
  const { legalIds, selected, drag, ghostRef, startDrag, tapCard, play, departure } = useHandPlay(legal, (card) => {
    setPassed(null);
    setGame((g) => (g?.deal ? { ...g, deal: playCard(g.deal, HUMAN, card) } : g));
  });
  // Every move unmounts the focused control (a played card, the bid buttons);
  // this puts focus back on the table instead of <body>.
  const tableRef = useFocusRescue<HTMLDivElement>(['.sz-tbl__actions', '.sz-tbl__hand']);

  if (!game && asking) {
    return (
      <div className="sz-tbl" dir="ltr">
        <div className="sz-tbl__stage sz-tbl__stage--bare">
          <div className="sz-tbl__actions sz-tbl__actions--centre" dir="rtl">
            <TrixWays onPick={chooseWay} />
          </div>
        </div>
      </div>
    );
  }
  if (!game) {
    return <div className="py-16 text-center text-sm text-muted-foreground">جاري التوزيع…</div>;
  }

  const turnSeat = deal ? (deal.contract === 'trix' ? deal.turn : deal.round.turn) : null;
  const canPass = theirTurn && deal?.contract === 'trix' && legal.length === 0;

  const doPass = () => {
    setPassed(HUMAN);
    setGame((g) => (g?.deal ? { ...g, deal: pass(g.deal, HUMAN) } : g));
  };

  /** The others say at the same moment, so nobody hears what the reader chose. */
  const sayDoubles = (cards: string[]) =>
    setGame((g) => (g?.deal && doublable(g.deal, HUMAN).length > 0 ? { ...g, deal: doubleForComputers(doubleCards(g.deal, HUMAN, cards)) } : g));

  const nameContract = (contract: Contract) =>
    setGame((g) => (g && g.hands ? chooseContract(g, contract) : g));

  const nextDeal = () => {
    setPassed(null);
    setGame((g) => {
      if (!g?.deal || g.deal.phase !== 'complete') return g;
      const finished = finishDeal(g);
      return finished.complete ? finished : beginDeal(finished);
    });
  };

  const { totals, winner } = standings(game);
  const names = TABLE_NAMES;
  const teams = game.options.teams;
  const units = teams ? ['فريقك', 'الخصوم'] : names;
  const king = kingOf(game);
  const isKing = game.hands !== null && king === HUMAN && !crowning;
  const dealOver = deal?.phase === 'complete' && trick.clear;
  const over = game.complete || dealOver;
  const doublingNow = toDouble.length > 0 || doubling.revealing;
  /** The reader's cards that are in the middle of the table, not in the hand. */
  const lifted = new Set(
    [...toDouble, ...(doubling.revealing ? doubles.filter(({ seat }) => seat === HUMAN).map(({ card }) => card) : [])].map(({ id }) => id),
  );
  /** What the deal on the table brings each seat; an avoidance contract already costs while it runs. */
  const brought = deal && (deal.contract !== 'trix' || dealOver) ? scoreDeal(deal) : null;
  /** The same per side: partners together, or every seat alone. */
  const sides = totals.map((total, i) => {
    const now = brought && (teams ? brought[i] + brought[i + 2] : brought[i]);
    return { name: units[i], brought: now, total: total + (now ?? 0) };
  });
  const won = game.complete ? winner === 0 : dealOver && deal.contract === 'trix' && deal.out[0] === HUMAN;
  const lanes = deal?.contract === 'trix' ? deal : null;

  /** What stands by a seat's name: its place, a pass or the cards left in التركس; otherwise what the deal cost it. */
  const seatNote = (seat: number): React.ReactNode => {
    if (dealOver) return undefined;
    if (lanes) {
      const place = lanes.out.indexOf(seat);
      if (place >= 0) return <bdi dir="ltr">{signedPoints(TRIX_POSITION[place])}</bdi>;
      return passed === seat ? 'باس' : lanes.hands[seat].length;
    }
    return brought && brought[seat] !== 0 ? <bdi dir="ltr">{signedPoints(brought[seat])}</bdi> : undefined;
  };
  const best = brought && Math.max(...brought);
  const moodOf = (seat: number): Mood => {
    if (line?.seat === seat) return line.sour ? 'sad' : 'happy';
    if (dealOver && brought) return brought[seat] === best ? 'happy' : 'sad';
    // Nobody wants a trick here, unless it cost nothing.
    return trick.winner === seat && deal?.contract === 'tricks' ? 'sad' : 'calm';
  };
  const noteKey = (seat: number): string => `${passed === seat}${lanes?.out.includes(seat)}${brought?.[seat]}`;

  return (
    <div ref={tableRef} className="flex h-full select-none flex-col">
      {/* One persistent polite region for everything the other seats do. */}
      <div role="status" className="sr-only">{announcement}</div>
      <TableMenu
        scores={[
          ...totals.map((total, i) => ({ label: units[i], value: pointsText(total), ours: i === 0 })),
          { label: 'المملكة', value: Math.min(game.kingdom + 1, TRIX_PLAYERS) },
        ]}
        stats={record.stats}
        large={large}
        onLarge={toggleLarge}
        onNew={() => fresh(teams)}
      >
        <ModeSwitch
          options={[
            { value: true, label: 'شراكة' },
            { value: false, label: 'فردي' },
          ]}
          value={teams}
          onChange={chooseWay}
        />
      </TableMenu>

      <ContractBar
        start={{ label: teams ? 'لنا' : 'أنت', value: pointsText(sides[0].total) }}
        end={
          teams
            ? { label: 'لهم', value: pointsText(sides[1].total) }
            : { label: 'المملكة', value: `${Math.min(game.kingdom + 1, TRIX_PLAYERS)}/${TRIX_PLAYERS}` }
        }
        king={!game.complete && <SeatFace seat={king} />}
        remaining={game.remaining}
        current={deal?.contract ?? null}
        summary={deal ? `الطلب ${CONTRACT_INFO[deal.contract].name}، الملك ${names[king]}` : ''}
      />

      <div className="sz-tbl" dir="ltr">
        <div className={cn('sz-tbl__stage', (lanes || isKing || crowning || over || doublingNow) && 'sz-tbl__stage--open', over && 'sz-tbl__stage--bare')}>
          {deal && !lanes && !dealOver && (
            <div key={deal.contract} className="sz-tbl__emblem">
              <ContractMark contract={deal.contract} />
            </div>
          )}

          {[2, 1, 3].map((seat) => (
            <TableSeat
              key={seat}
              position={SEAT_POSITIONS[seat]}
              name={names[seat]}
              king={king === seat && !game.complete}
              count={over ? 0 : handCount(game, seat)}
              note={seatNote(seat)}
              noteKey={noteKey(seat)}
              avatar={<Face seat={seat} mood={moodOf(seat)} />}
              ours={teams && seat === 2}
              total={teams || game.complete ? undefined : pointsText(sides[seat].total)}
              says={!game.complete && line?.seat === seat ? line : undefined}
              open={<OpenDoubles cards={doubling.openAt(seat)} />}
              turn={deal?.phase === 'playing' ? turnSeat === seat && trick.clear && !doubling.revealing : game.hands !== null && king === seat}
            />
          ))}

          <div className="sz-tbl__centre">
            {lanes && !dealOver ? (
              <Lanes
                laid={lanes.layout.laid}
                mine={legalIds}
                onLay={(id) => legal.filter((card) => card.id === id).forEach(play)}
              />
            ) : (
              <TableTrick
                places={[2, 1, 3, HUMAN].map((seat) => ({
                  position: SEAT_POSITIONS[seat],
                  seatName: names[seat],
                  card: trick.plays.find((played) => played.seat === seat)?.card,
                }))}
                winner={trick.winner === null ? null : SEAT_POSITIONS[trick.winner]}
                sweeping={trick.sweeping}
                large={large}
                slapped={deal ? slapsFeared(deal.contract) : undefined}
                doubled={doubling.sealed}
                departure={departure}
              />
            )}
          </div>

          <div
            className={cn('sz-tbl__actions', (over || isKing || !deal || doublingNow) && 'sz-tbl__actions--centre')}
            data-focus-group="actions"
            dir="rtl"
          >
            {game.complete ? (
              <MatchEnd
                title={endTitle(winner, teams)}
                record={record}
                line={lastWord}
                mark={<ContractMark contract="trix" />}
                onAgain={() => fresh(teams)}
                result={resultOf(winner, teams, totals)}
              >
                <DealScores rows={sides.map((side) => ({ ...side, brought: null }))} />
              </MatchEnd>
            ) : crowning ? (
              <Crowning order={Array.from({ length: TRIX_PLAYERS }, (_, i) => (game.firstKing + i) % TRIX_PLAYERS)} now={game.kingdom} />
            ) : isKing ? (
              <>
                <p className="text-lg">أنت الملك، اختر الطلب</p>
                <ContractPicker available={game.remaining} onPick={nameContract} />
              </>
            ) : !trick.clear ? (
              !trick.sweeping && <button type="button" onClick={trick.skip} aria-label="كمّل" className="sz-tbl__skip" />
            ) : deal && dealOver ? (
              <div className="sz-tbl__result">
                <p className="sz-tbl__result-title">{CONTRACT_INFO[deal.contract].name}</p>
                <SettledDoubles doubles={doubles.map(({ seat, card }) => ({ card, name: seat === HUMAN ? null : names[seat] }))} />
                <DealScores rows={sides} />
                <button type="button" onClick={nextDeal} className="sz-tbl__go">
                  {finishDeal(game).complete ? 'النتيجة النهائية' : 'الطلب الجاي'}
                </button>
              </div>
            ) : deal && toDouble.length > 0 ? (
              <DoublePanel cards={toDouble} worth={CONTRACT_INFO[deal.contract].worth} large={large} onSay={sayDoubles} />
            ) : doubling.revealing ? (
              <DoubleReveal
                shown={doubles.map(({ seat, card }) => ({ card, position: SEAT_POSITIONS[seat], name: names[seat] }))}
                large={large}
                onSkip={doubling.skip}
              />
            ) : deal?.phase === 'doubling' ? (
              <p>{DOUBLING_TEXT}</p>
            ) : deal ? (
              canPass ? (
                <button type="button" onClick={doPass} className="sz-tbl__go">
                  باس
                </button>
              ) : (
                <p>{theirTurn ? 'دورك — نزّل ورقة' : `دور ${names[turnSeat ?? 0]}…`}</p>
              )
            ) : (
              <p className="text-lg">الطلب عند الملك {names[king]}…</p>
            )}
          </div>

          {won && <WinBurst marks={SUITS.map((suit) => <SuitMark key={suit} suit={suit} />)} />}

          <TableHand
            cards={over ? [] : hand}
            large={large}
            legalIds={legalIds}
            selected={selected}
            doubled={doubling.sealed}
            lifted={lifted}
            onPress={startDrag}
            onTap={tapCard}
          />
        </div>
      </div>

      {drag && <CardGhost drag={drag} ghostRef={ghostRef} large={large} doubled={doubling.sealed.has(drag.payload.id)} />}
    </div>
  );
}

export function TrixRules() {
  return (
    <>
      <p>تركس لعبة أربعة لاعبين بلا طرنيب، تُلعب عشرين مصفًا: أربع ممالك، لكل لاعب مملكة يختار فيها الطلبات الخمسة.</p>
      <ul className="list-disc space-y-1 ps-5">
        {CONTRACTS.map((contract) => (
          <li key={contract}>{CONTRACT_INFO[contract].name}</li>
        ))}
      </ul>
      <ul className="list-disc space-y-1 ps-5">
        <li>البنات: كل بنت −25. الديناري: كل دينارية −10. اللطوش: كل لطش −15. شيخ الكبة: من يأخذه −75.</li>
        <li>
          الدبل: في البنات وشيخ الكبة، من معه بنت أو الشيخ له أن يدبلها قبل أول ورقة، والكل يختار بالسر معًا. من يأكل المدبّلة يخسر
          ضعفها، وتُضاف قيمتها لمن دبلها. وإن أكلها صاحبها أضيفت لمن بدأ الأكلة.
        </li>
        <li>التركس: ابدأ من الشاب، ومن أنهى أوراقه أولًا +200 ثم +150 ثم +100 ثم +50.</li>
        <li>يمشي الدور إلى اليمين، ويجب اتباع اللون. وفي شيخ الكبة لا تبدأ بالكبة إلا إن كانت كل أوراقك كبة.</li>
        <li>شراكة: المتقابلان شريكان وتُجمع نقاطهما. فردي: كل لاعب لنفسه.</li>
        <li>أول مملكة لمن وصله سبعة الكبة في أول توزيع، ثم تنتقل إلى اليمين. والملك يرى أوراقه ويختار الطلبات بأي ترتيب.</li>
        <li>ينتهي الطلب حين يؤكل شيخ الكبة، أو رابع بنت، أو آخر دينارية.</li>
        <li>
          أونلاين: افتح طاولة وادعُ أصحابك برابطها، والمقاعد الفارغة يلعبها الحاسوب. لكل حركة 30 ثانية، ومن ينفد وقته يلعب
          عنه الحاسوب حتى يعود. تُحتسب الطاولة في التصنيف حين يجلس لاعبان على الأقل في طرفين متنافسين.
        </li>
      </ul>
    </>
  );
}

function handCount(game: TrixGame, seat: number): number {
  const deal = game.deal;
  if (!deal) return game.hands ? game.hands[seat].length : 0;
  return deal.contract === 'trix' ? deal.hands[seat].length : deal.round.hands[seat].length;
}
