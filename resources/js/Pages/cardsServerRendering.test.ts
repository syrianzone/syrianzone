import { createElement, Suspense } from 'react';
import ReactDOMServer from 'react-dom/server';
import { createInertiaApp } from '@inertiajs/react';
import { DirectionProvider } from '@radix-ui/react-direction';
import { describe, expect, it } from 'vitest';
import { QueryProvider } from '@/Providers/QueryProvider';
import type { BarsisView, CardTable, LudoView, TarneebView } from '@/Domain/cards/types';

/** Renders a page the way the SSR server does (resources/js/ssr.tsx). */
async function renderOnServer(component: string, props: Record<string, unknown>, url: string): Promise<string> {
  const page = {
    component,
    url,
    version: '',
    props: { errors: {}, auth: { user: null }, dev: { enabled: false, roles: [], currentRole: null }, sitePopup: null, siteNavigation: null, ...props },
  };
  const rendered = await createInertiaApp({
    page: page as never,
    render: ReactDOMServer.renderToString,
    resolve: (name: string) => import(`./${name}.tsx`),
    setup: ({ App, props: appProps }) =>
      createElement(DirectionProvider, { dir: 'rtl' }, createElement(QueryProvider, null, createElement(Suspense, { fallback: null }, createElement(App, appProps)))),
  });
  return (rendered as unknown as { body: string }).body.replace(/<script data-page="[^"]*"[^>]*>.*?<\/script>/s, '').replaceAll('<!-- -->', '');
}

const seats = (status: CardTable['status']): CardTable['seats'] => [
  { seat: 0, player: { handle: 'sami', rating: 1216 }, bot: false, away: false },
  { seat: 1, player: { handle: 'rana', rating: 1184 }, bot: false, away: false },
  { seat: 2, player: null, bot: status !== 'waiting', away: false },
  { seat: 3, player: null, bot: status !== 'waiting', away: false },
];

function tarneebTable(status: CardTable['status']): CardTable {
  const state: TarneebView = {
    match: { round: 2, dealer: 2, scores: [9, 14], winner: null, target: 41 },
    round: {
      dealer: 2,
      phase: 'playing',
      trump: 'H',
      declarer: 1,
      turn: 0,
      high_bid: 8,
      high_seat: 1,
      actions: [{ seat: 3, pass: true }, { seat: 0, value: 7 }, { seat: 1, value: 8 }, { seat: 2, pass: true }, { seat: 0, pass: true }],
      trick: [{ seat: 1, card: 'H12' }],
      last_trick: null,
      tricks: [0, 0],
      hand_sizes: [13, 12, 13, 13],
    },
    last_round: null,
  };
  return {
    code: 'abcd1234',
    game: 'tarneeb',
    status,
    teams: true,
    creator_seat: 0,
    seats: seats(status),
    rated: status !== 'waiting',
    result: null,
    rating_changes: null,
    end_reason: null,
    expires_at: status === 'waiting' ? '2026-12-15T12:00:00.000Z' : null,
    created_at: '2026-12-15T10:00:00+00:00',
    updated_at: '2026-12-15T10:00:00+00:00',
    version: 4,
    step: 6,
    my_seat: null,
    hand: null,
    legal: null,
    state: status === 'waiting' ? null : state,
    turn: status === 'waiting' ? null : 0,
    deadline_at: null,
    next_at: null,
    server_now: '2026-12-15T10:00:00.000Z',
  };
}

// The first render imports the whole page tree, which is slow on a cold cache.
describe('online card pages on the server', { timeout: 30_000 }, () => {
  it('opens the tarneeb lobby from ?mode=online with a sign-in link for guests', async () => {
    const html = await renderOnServer('Games/Tarneeb/Index', {}, '/games/tarneeb?mode=online');
    expect(html.match(/<h1[\s>]/g)).toHaveLength(1);
    expect(html).toContain('العب طرنيب أونلاين');
    expect(html).toContain('/auth/google?redirect=%2Fgames%2Ftarneeb%3Fmode%3Donline');
  });

  it('keeps the offline trix table at /games/trix', async () => {
    const html = await renderOnServer('Games/Trix/Index', {}, '/games/trix');
    expect(html).toContain('تركس');
    expect(html).not.toContain('سجّل الدخول للعب أونلاين');
  });

  it('renders a waiting table with its seats and teams', async () => {
    const html = await renderOnServer('Games/Cards/Online', { table: tarneebTable('waiting') }, '/games/tarneeb/play/abcd1234');
    expect(html.match(/<h1[\s>]/g)).toHaveLength(1);
    expect(html).toContain('sami');
    expect(html).toContain('rana');
    expect(html.match(/مقعد فارغ/g)?.length).toBe(2);
    expect(html).toContain('الفريق الأول');
    expect(html).toContain('سجّل الدخول لتجلس إلى الطاولة');
  });

  it('renders an active table for a spectator: the played card, the trump, and no hand', async () => {
    const html = await renderOnServer('Games/Cards/Online', { table: tarneebTable('active') }, '/games/tarneeb/play/abcd1234');
    expect(html).toContain('rana: Q كبة (♥)');
    expect(html).toContain('الطرنيب كبة');
    expect(html).toContain('الطلب 8 من rana');
    expect(html).toContain('تشاهد الطاولة');
    expect(html).not.toContain('sz-tbl__hand');
  });

  it('renders a leaderboard and a profile', async () => {
    const players = [{ handle: 'sami', rating: 1216, wins: 1, losses: 0, draws: 0, games: 1, rank: 1 }];
    const board = await renderOnServer('Games/Cards/Leaderboard', { game: 'trix', players }, '/games/trix/leaderboard');
    expect(board).toContain('ترتيب لاعبي التركس');
    expect(board).toContain('/games/trix/players/sami');

    const finished = { ...tarneebTable('finished'), end_reason: 'complete', result: { totals: [41, 20], winner: 0 }, rating_changes: [16, -16, null, null] };
    const profile = await renderOnServer('Games/Cards/Player', { game: 'tarneeb', player: players[0], recent: [finished] }, '/games/tarneeb/players/sami');
    expect(profile).toContain('لاعب طرنيب أونلاين');
    expect(profile).toContain('فوز');
    expect(profile).toContain('+16');
  });
});

function raceTable(game: 'ludo' | 'barsis', status: CardTable['status']): CardTable {
  const pieces = [0, 1, 2, 3].map(() => [-1, -1, -1, -1]);
  const state: LudoView | BarsisView =
    game === 'ludo'
      ? { players: 4, pieces, turn: 1, phase: 'roll', roll: null, sixes: 0, winner: null, last: { seat: 0, roll: 6, piece: 0, from: -1, to: 0, captured: [] } }
      : { players: 4, pieces, turn: 0, phase: 'move', throws: [1, 3], pool: [10, 1, 3], winner: null, last: { seat: 0, ups: [1, 3] } };
  return {
    ...tarneebTable(status),
    game,
    teams: game === 'barsis',
    state: status === 'waiting' ? null : state,
    turn: status === 'waiting' ? null : state.turn,
  };
}

describe('online race pages on the server', { timeout: 30_000 }, () => {
  it('opens the ludo and barsis lobbies from ?mode=online', async () => {
    const ludo = await renderOnServer('Games/Ludo/Index', {}, '/games/ludo?mode=online');
    expect(ludo.match(/<h1[\s>]/g)).toHaveLength(1);
    expect(ludo).toContain('العب لودو أونلاين');
    const barsis = await renderOnServer('Games/Barsis/Index', {}, '/games/barsis');
    expect(barsis).toContain('لوح البرسيس');
    expect(barsis).toContain('رمية</button>');
  });

  it('renders a waiting race table with its seats', async () => {
    const html = await renderOnServer('Games/Race/Online', { table: raceTable('barsis', 'waiting') }, '/games/barsis/play/abcd1234');
    expect(html.match(/<h1[\s>]/g)).toHaveLength(1);
    expect(html.match(/مقعد فارغ/g)?.length).toBe(2);
    expect(html).toContain('الفريق الثاني');
    expect(html).toContain('سجّل الدخول لتجلس إلى الطاولة');
  });

  it('renders an active race table for a spectator: the board, the throws, and no controls', async () => {
    const barsis = await renderOnServer('Games/Race/Online', { table: raceTable('barsis', 'active') }, '/games/barsis/play/abcd1234');
    expect(barsis).toContain('لوح البرسيس');
    expect(barsis).toContain('<span>10</span><span>خال</span><span>3</span>');
    expect(barsis).toContain('تشاهد الطاولة');
    expect(barsis).not.toContain('رمية</button>');
    const ludo = await renderOnServer('Games/Race/Online', { table: raceTable('ludo', 'active') }, '/games/ludo/play/abcd1234');
    expect(ludo).toContain('لوح اللودو');
    expect(ludo).toContain('النرد: 6');
  });

  it('names the race game on its leaderboard', async () => {
    const board = await renderOnServer('Games/Cards/Leaderboard', { game: 'barsis', players: [] }, '/games/barsis/leaderboard');
    expect(board).toContain('ترتيب لاعبي البرسيس');
  });
});

