# Games (الألعاب)

The `/games` module is a hub-and-spoke arcade: `/games` lists every game as a
tile, and each game lives at its own real URL under `/games/<slug>`. Most pages are
fully client-side — no controller, no props, no database, no API; the online
modes of Arbaa and chess are the exception (see below).

Unlike `/muslim`, the sub-pages here are **real server routes**, not a
`?tab=` query parameter. A game URL is shareable, survives a reload, and
renders on the server like any other Inertia page.

---

## 1. Routes

| Method | Path | Inertia component | Notes |
|---|---|---|---|
| GET | `/games` | `Games/Index` | Hub: a window into every game with a world, «دست اليوم», and the rest of `GAMES` as tiles |
| GET | `/games/arbaa` | `Games/Arbaa/Index` | Playable (الأربعة تربح, four in a row: two players on one device or by a shared link, against the computer, or online) |
| GET | `/games/arbaa/play/{code}` | `Games/Arbaa/Online` | One online game, props `{game}` (`ArbaaPageController@play`; 404 for an unknown code; noindex) |
| GET | `/games/arbaa/leaderboard` | `Games/Arbaa/Leaderboard` | The top 100 rated players, props `{players}` (`ArbaaPageController@leaderboard`; indexed) |
| GET | `/games/arbaa/players/{handle}` | `Games/Arbaa/Player` | A player's profile and last 20 finished games, props `{player, recent}` (404 for an unknown handle; noindex) |
| GET | `/games/chess` | `Games/Chess/Index` | Playable (شطرنج: two players on one device, against the computer, or online; `?mode=online` opens the lobby) |
| GET | `/games/chess/play/{code}` | `Games/Chess/Online` | One online game, props `{game}` (`ChessPageController@play`; 404 for an unknown code; noindex) |
| GET | `/games/chess/leaderboard` | `Games/Chess/Leaderboard` | The top 100 rated chess players, props `{players}` (indexed) |
| GET | `/games/chess/players/{handle}` | `Games/Chess/Player` | A chess player's profile and last 20 finished games, props `{player, recent}` (404 for a handle that never played chess; noindex) |
| GET | `/games/2048` | `Games/2048/Index` | Playable |
| GET | `/games/solitare` | `Games/Solitare/Index` | Playable (Klondike; `?today` opens the deal of the day) |
| GET | `/games/tarneeb` | `Games/Tarneeb/Index` | Playable (Tarneeb vs three AI; `?mode=online` opens the online lobby) |
| GET | `/games/trix` | `Games/Trix/Index` | Playable (Trix vs three AI; single or coop; `?mode=online` opens the online lobby) |
| GET | `/games/ludo` | `Games/Ludo/Index` | Playable (لودو: 2 to 4 players against the computer; `?mode=online` opens the online lobby) |
| GET | `/games/barsis` | `Games/Barsis/Index` | Playable (برسيس: the cowrie-shell cross game, one against one or two teams of two, against the computer; `?mode=online` opens the online lobby) |
| GET | `/games/microbus` | `Games/Microbus/Index` | Playable (ورا الشوفير: hands out the change on a Syrian microbus; one player, no online mode) |
| GET | `/games/tawla` | `Games/Tawla/Index` | Playable (طاولة الزهر: محبوسة and فرنجية in a café, against the computer or a friend beside you; no online mode) |
| GET | `/games/kahraba` | `Games/Kahraba/Index` | Playable (إجت الكهربا: runs what a Syrian house needs before the power goes again; one player, no online mode) |
| GET | `/games/siniyeh` | `Games/Siniyeh/Index` | Playable (صينية الحلو: a block puzzle on the tray of a sweets shop, with customers, classic, or the tray of the day; `?today` opens the last; one player, no online mode) |
| GET | `/games/{tarneeb,trix}/play/{code}` | `Games/Cards/Online` | One online table, props `{table}` with the viewer's own hand only (`CardPageController@play`; 404 for an unknown code; noindex) |
| GET | `/games/{ludo,barsis}/play/{code}` | `Games/Race/Online` | One online race table, props `{table}` (`CardPageController@play`; noindex) |
| GET | `/games/{tarneeb,trix,ludo,barsis}/leaderboard` | `Games/Cards/Leaderboard` | The top 100 rated players of that game, props `{game, players}` (indexed) |
| GET | `/games/{tarneeb,trix,ludo,barsis}/players/{handle}` | `Games/Cards/Player` | A player's record in that game and last 20 finished tables, props `{game, player, recent}` (noindex) |
| GET | `/games/officials` | `Games/Officials/Index` | Playable (وجوه الدولة: a face quiz on the current ministers, governors and presidential advisors; `OfficialsGameController@show` passes the pool built by `App\Services\Games\OfficialsQuizPool` from the `/govtcvs` tenures; see §Officials quiz) |
| GET | `/games/jisr` | `Games/Jisr/Index` | Playable (Jisr geographic bridge game from Syria to the world; MapLibre 2D/3D + precomputed graph) |
| GET | `/aman/fakenews` | `FakeNewsTest/Index` | Moved under [Aman](aman.md) (`/games/fakenews` 301-redirects here); media-literacy & fake-news verification quiz (`FakeNewsTestController`, backed by `resources/data/fake-news-claims.json` and `/api/v1/fakenews/{stats,answer,result}`) |

The classic arcade routes (`arbaa`, `2048`, `solitare`, `tarneeb`, `trix`, `ludo`, `barsis`, `microbus`, `tawla`, `kahraba`, `siniyeh`) are public closures in `routes/web.php` with no middleware, no throttle and no auth gate — they are static shells, exactly like `/muslim`. `/aman/fakenews` (with `/games/fakenews` permanently redirecting) is served by `FakeNewsTestController@index` and records anonymous aggregate claim statistics via `/api/v1/fakenews/*`.

The registry also carries `president`, which is `external` (hosted on another
domain), so the hub opens it in a new tab and this app has no route for it.

Guess Who is not one of these shells: it is the online, multiplayer game hosted
by `GuessWhoController` at `/guesswho`, and it is currently marked `comingSoon`
in `GAMES`, so the hub shows an inert card and nothing else in the UI links to
it. Its route, API and admin surface stay live for direct access. Its record in
`resources/data/seo.json` sets `"sitemap": false`; drop that when the hub card
links to the game again.

The offline modes of Arbaa (الأربعة تربح) have no backend. "Play with a friend" works in two ways:
both players on one device, or remotely by passing a link. In friend mode the
address bar always holds the position as `?m=<moves>`: the columns played, in
order, as the digits 1–7 counted from the right as the board is drawn (for
example `/games/arbaa?m=4453`). A friend opens the link, plays one move, and
shares the new link back. The page replays the moves on load and rejects an
illegal list with an error toast. A shared position keeps the canonical URL of
`/games/arbaa` (the canonical path drops the query), so it does not become a
separate search page. The computer
opponent is a small negamax search in `_lib/arbaa.ts` and runs on the main
thread. It looks 2, 4 or 8 moves ahead (easy also plays a random column a third
of the time), and scores a line of three by the row its empty square is on: the
first player gets the odd rows late in the game, the second the even ones. A test
plays the levels against each other, so each stays stronger than the one below.

### Arbaa online

Arbaa also has an online mode: two signed-in accounts play a rated game on
two devices. The server is the only referee.

**Accounts and handles.** Online play uses the site's account system (Google
sign-in; a web session with CSRF, or a mobile Bearer token). A guest is sent
to `/auth/google?redirect=<path>`. Before the first game, an account picks a
public handle: 3 to 20 Arabic or Latin letters, digits or underscores, unique
without regard to case (`arbaa_players.handle_key` holds the lowercased
handle). Everything public (the lobby, games, the leaderboard, profiles) shows
the handle only, never the account name, email or avatar.

**Code.**

| Part | File |
|---|---|
| Rules (PHP port of `_lib/arbaa.ts`) | `app/Support/Arbaa/ArbaaRules.php` |
| Game logic, clocks, Elo, limits | `app/Services/Arbaa/ArbaaGames.php` |
| JSON shapes (`ArbaaGame`, `ArbaaPlayer`) | `app/Services/Arbaa/ArbaaPresenter.php` |
| Validation | `app/Services/Arbaa/ArbaaRequestRules.php` |
| Refusals | `app/Exceptions/Arbaa/ArbaaActionException.php` |
| API and pages | `ArbaaController`, `ArbaaPageController` |
| Realtime event | `app/Events/ArbaaGameUpdated.php` |
| Sweep | `app/Console/Commands/SweepArbaaGames.php` (`arbaa:sweep`) |
| Tables | `arbaa_players`, `arbaa_games` |

The API is described in [api.md §13](../reference/api.md#13-arbaa-online-api-apiv1arbaa).

**Rules parity.** `tests/fixtures/arbaa-parity.json` holds move lists with
their outcome (legal or not, winner, draw, side to move, winning cells). The
TypeScript engine writes it (`_lib/arbaa.parity.test.ts`) and
`tests/Feature/Arbaa/ArbaaRulesParityTest.php` replays every case in PHP, so
the online referee and the offline modes cannot disagree.

**A game.** The creator opens a game with a pace: `live` gives each side 120
seconds per move, `daily` gives 24 hours. The game waits in the lobby until
another account joins; the creator is player one and moves first. The board
is stored as `moves`, the same digit string as the offline `?m=` link. Every
write runs in a transaction that holds the game row (`lockForUpdate`). A move
carries `ply`, the number of moves its client saw. When `ply` does not match,
the move is refused with `409`, so a double submit or two requests at once
cannot apply twice. Each change increments `version`.

**Clocks.** `turn_deadline_at` is the time of the last change plus the pace's
seconds. When the side to move misses it, that side loses (`end_reason:
timeout`). A waiting game that nobody joins within 24 hours is cancelled
(`end_reason: expired`). Clocks are settled lazily: whenever a game is read or
written (including the lobby and the `me` list), under the row lock. The
`arbaa:sweep` command runs every five minutes (`routes/console.php`,
`withoutOverlapping`) and settles the games that nobody reads, through the
same code.

**Rating.** A finish is rated only when at least two moves were played. A
resignation or a timeout before that ends the game as `aborted`: no winner, no
rating change, not in any record. A rated finish uses Elo: every player starts
at 1200, K = 32, the expected score of player one is
E = 1 / (1 + 10^((R2 − R1) / 400)), player one's change is round(K × (S − E))
and player two's is exactly the negative. Ratings and the wins, losses, draws
and games counters change in the same transaction as the finish. A player's
rank is 1 + the number of rated players with a higher rating (equal ratings
share a rank). It is null until the first rated game. The leaderboard leaves
out players without a rated game and accounts that are banned or deleted.

**Limits.** An account can have at most 3 waiting games and 20 active games
(`409` beyond). It cannot join its own game. Only the two players can move or
resign (`403` for anyone else); anyone can watch.

**Realtime.** After each change the server broadcasts `ArbaaGameUpdated`
(`ShouldBroadcastNow`) on the public channel `arbaa.game.{code}` as
`arbaa.state`, with the payload `{game}`. A broadcast failure is reported and
never fails the request. The client listens through `initEcho()` and also polls
`GET /api/v1/arbaa/games/{code}`: every 2 seconds while it waits for the
opponent and the socket is not connected, every 15 seconds when it is. It
ignores a payload whose `version` is lower than the one it shows.

**SEO.** `/games/arbaa/play/*` and `/games/arbaa/players/*` are in
`SeoMeta::NOINDEX_PREFIXES` and `public/robots.txt`. `/games/arbaa/leaderboard`
has its own record in `resources/data/seo.json` and its own card
(`games-arbaa-leaderboard`).

### Chess appearance

The options hold eleven boards and five piece sets, shown on the board behind
them at once. The first is the mosaic box with its set of mother-of-pearl. The
board, dragged pieces and promotion dialog share the choice. Local, computer
and online games read the same device preference from
`sz-games-chess-appearance` after hydration. It does not change the site theme,
the opponent's board or the current position.

### Chess online

«شطرنج» is built on the Arbaa online pattern above: the same accounts,
row locks with a
`ply` guard on every write, lazy clock settlement plus a sweep, Elo (1200,
K 32) with the same aborted rule, the same limits, and Reverb with a polling
fallback. What differs is below.

**One handle for all online games.** Chess has no handle of its own: the
public handle is the account's games handle in `arbaa_players`, so a player
picks it once (`PUT /api/v1/chess/me` and `PUT /api/v1/arbaa/me` write the same
row). Chess keeps its own rating and record in `chess_players`, created when
the account first opens or joins a chess game.

**Code.**

| Part | File |
|---|---|
| Rules: legal moves, check, mate, stalemate, draws, FEN | `app/Support/Chess/ChessPosition.php`, `app/Support/Chess/ChessRules.php` |
| Game logic, clocks, draw offers, Elo, limits | `app/Services/Chess/ChessGames.php` |
| JSON shapes (`ChessGame`, `ChessPlayer`) | `app/Services/Chess/ChessPresenter.php` |
| Validation, refusals | `app/Services/Chess/ChessRequestRules.php`, `app/Exceptions/Chess/ChessActionException.php` |
| API and pages | `ChessController`, `ChessPageController` |
| Realtime, sweep | `app/Events/ChessGameUpdated.php` (`chess.game.{code}`, `chess.state`), `chess:sweep` (every minute) |
| Client rules (chess.js) | `_lib/chess.ts` |
| Computer opponent | `_lib/chessAi.ts` |
| Board, pieces, move list, lobby | `_components/chess/` |
| Tables | `chess_players`, `chess_games`, `chess_matchmaking_queues` |

The API is described in [api.md §14](../reference/api.md#14-chess-online-api-apiv1chess).

**The referee.** The server has its own move generator (0x88 board) and
never trusts the client. A move is UCI (`e2e4`, `e1g1`, `e7e8q`; a promotion
must name its piece). The server replays the stored moves, plays the new one,
and ends the game on checkmate, then stalemate, insufficient material, the
third occurrence of a position, or 100 half-moves without a capture or pawn
move, in that order (so a mate on the hundredth half-move wins). Repetition
and the fifty-move rule apply at once, without a claim, as chess.js reports
them. Where the rules have a choice, they follow chess.js: a position repeats
by placement, side to move, castling rights and the en passant square, which
counts only when an enemy pawn stands beside the pawn that moved two squares;
insufficient material is K v K, K and one minor piece v K, or bishops only, all
on one colour.

**Parity.** `tests/fixtures/chess-parity.json` is written from chess.js by
`_lib/chess.parity.test.ts`: about 60 games (hand-written cases for castling
through and out of check, en passant including pinned captures, every
promotion, each draw, illegal moves, plus seeded random games) with the
final FEN, check, the sorted legal moves and the ending, and perft counts for
the six standard test positions. `tests/Feature/Chess/ChessRulesParityTest.php`
replays every case in PHP, and `_lib/chessAi.test.ts` checks the computer's
search board against the same perft counts. Regenerate only when the cases
change: `UPDATE_CHESS_PARITY=1 npx vitest run resources/js/Pages/Games/_lib/chess.parity.test.ts`.

**Matchmaking.** A search takes the oldest open seat at the requested pace or
opens a seat for 60 seconds. The server locks one queue row per pace, even
when no game exists yet. It locks and checks the candidate game again before
starting its clock. A repeated search at the same pace resumes the original
wait without extending it. Players can stop a search or retry after expiry.
A shared game link can still take an open seat.

**Clocks.** New games use `blitz` (5 minutes + 3 seconds per move) or `rapid`
(10 + 5). Old active daily games retain their existing clocks. Each side's first move has
60 seconds and does not touch the banks; the banks run from white's second
move. A move charges the time thought (`now - turn_started_ms`) and then adds
the increment. The server keeps the banks as they were when the turn began
plus `turn_started_ms`, and answers `server_now`, so a client runs the clock
locally between updates and corrects for its own clock's error. When the side
to move runs out, it loses (`timeout`), unless the opponent has only a king, or
a king and one knight or bishop: then the game is drawn
(`timeout_insufficient`). A first move that never comes aborts the game.

**Draw offers.** `POST …/draw` with `offer`, `accept` or `decline`. An offer
stands until the opponent accepts, declines or moves (moving declines it); a
counter-offer is an acceptance. An agreed draw before both sides moved is an
abort.

**The board.** `_components/chess/ChessBoard.tsx` is a left-to-right island in
the RTL page (`dir="ltr"`): files run a–h from the left for white, and the
board turns for black (the online page flips automatically for the black
player; a button flips it by hand). It is 64 buttons with roving focus (arrows,
Enter or Space to pick up and drop) inside a labelled group, each named for its
square and piece. A move is two taps or one drag (pointer events, with
`touch-action: none` only while the viewer may move). Legal squares show a dot
(a ring on a capture); the last move, a king in check and the picked-up piece
are highlighted. A promotion opens a dialog with the four pieces. The pieces
are drawn for the site (`ChessPiece.tsx`). The board paints all its squares in
one piece (`chess.css`): 64 painted squares leave hairlines on a phone's screen.

**Reactions.** Players can send six preset reactions from the smile button.
Only the two participants can read or send them. The server caches each
side's latest reaction for five seconds. The client polls every two seconds
while visible unless the player muted reactions. Sending has a four-second
cooldown and a limit of 12 per minute. Reactions close 30 seconds after the
game ends. No free text or reaction history is kept.

**Annotations and feedback.** Right-drag draws a private arrow. Right-click
highlights a square. Repeat a mark to remove it. Left-click, Escape or a new
position clears the marks. The browser generates the move and game sounds
after a user gesture and stores the mute preference on the device. A live
result covers the table with the final board, any Elo change and a way back over
the moves. Opening a past match does not replay the result.

**Local play.** `/games/chess` has the same three modes as Arbaa: a friend on
one device, the computer players (three levels; colours alternate each game), and
online. The computer lists its root moves with chess.js, so it only ever plays
what the board allows, and searches below the root on its own small board
(alpha-beta, depth 1/2/4, a capture-only quiescence search, material and
piece-square tables) because chess.js builds SAN and FEN for every move it
lists, which is too slow for a search.

**The computer's pause.** In Chess and Arbaa the computer waits a random
500–1500 ms before it replies (`_lib/computerTurn.ts`, used through
`_components/useComputerMove.ts`), so the person sees their own move land and
then the reply. While it waits the other player is lit and the board takes no
input. The pending move is tied to the position it was started
for: a new game, an undo, a mode or side change or leaving the page cancels it,
so a stale move never lands. The computer's chess move slides in from its start
square (Arbaa's disc already falls), and the last move stays highlighted.

Jisr uses a precomputed graph and a separate world bundle. The lobby defers
MapLibre until a round starts or resumes, and the result card loads when the
player opens sharing. The world URL contains a content hash and is shared by
the map and the result card.

Rebuild Jisr data with Python 3 and Shapely 2.1.2 using
`python scripts/jisr/build_data.py`. The builder adapts public-domain
[Natural Earth vectors](https://github.com/nvkelso/natural-earth-vector/tree/ca96624a56bd078437bca8184e78163e5039ad19/geojson)
using Jisr's country and connection overrides. The game rules credit the data
source and link to `/about` (which lists all map, library, and font
attributions alongside the rest of the site), while the site distributes the
full [third-party notices](../../public/licenses/jisr.txt) at
`/licenses/jisr.txt`.
Commit the generated graph and hashed world bundle together. Raw downloads
are a local cache under `scripts/jisr/raw/`.

### Tarneeb and Trix online

«طرنيب» and «تركس» have an online mode: four seats around one table, filled by
signed-in accounts, with the computer in every empty seat. Both games share one
table service; only the rules differ. The handle is the account's one games
handle (`arbaa_players`, as for chess).

**A table.** A player opens a table (sitting in seat 0; Trix also picks
partnerships or every player alone) and shares its link. Others sit in any
empty seat, or move to another one, until the table starts. Seats 0 and 2 are
partners, as are 1 and 3. The creator starts the table whenever they like, and
the computer takes the empty seats; four people seated start it at once. A
table nobody starts closes after two hours. The rules and their defaults are
the offline ones, unchanged: tarneeb to 41, dealer 0 first; Trix's twenty deals
with the first king holding the 7 of hearts.

**The referee and hidden hands.** The server deals (`random_int`
Fisher-Yates) and holds every hand in `card_tables.state`. The model hides
that column, and `CardPresenter::table()` adds one hand: the viewer's own,
with the actions it may take (`legal`). Every other seat is a card count.
Lobby lists carry no state at all, and the realtime event carries only the
table's version, so the socket never sees a card. Each action (bid, pass,
trump, contract, double, play) is checked by the PHP rules and carries the `step` its
client saw; a stale step is refused. Writes hold the table row in a
transaction. Being asked to double gives away the king or a queen, so a Trix deal is
doubled in one window of 12 s, the same whoever holds what (`CardGame::asked`): `turn`
is null for everyone, only `legal.doubles` tells a holder, an answer leaves `version`,
`step` and `updated_at` as they were, and a holder who says nothing doubles nothing and
is not marked away.

**Clocks and the computer.** Each action has 30 s. The table acts by itself
at `due_at_ms`: a computer seat plays 0.9 s after its turn begins (2.5 s after
a finished trick or a doubling, so people see it), a deal is scored and the next dealt 6 s
after it ends, and a player whose time runs out is marked away. The computer
then plays that seat, with the offline opponent's logic, until the player
taps «رجعت» or simply acts on their turn. When every player at the table is
away, nothing moves; after five minutes the table ends as `abandoned`,
unrated. As with chess, this is settled lazily on every read and write, one
due step at a time in table time, and `cards:sweep` (every minute) settles the
tables nobody is looking at. Clients poll (2 s without a socket, 15 s with
one), listen on `cards.table.{code}`, and fetch when `next_at` passes.

**Ratings.** Each game has its own Elo (from 1200, K 32) and record in
`card_players`. A table is rated when people sit in at least two scoring units
(the two teams, or two seats in solo Trix). At the end each player is compared
with every player in another unit by final points (more is a win, equal a
draw) and K is shared among those comparisons; with one person per team this
is plain Elo. A seat the computer took over still counts for its player.

**Code.**

| Part | File |
|---|---|
| Rules (the PHP side of `_lib/tarneeb.ts`, `_lib/trix.ts` and `_lib/cardGames/`) | `app/Support/Cards/{Cards,Tarneeb,Trix}.php` |
| Computer players (`_lib/tarneebAi.ts`, `_lib/trixAi.ts`) | `app/Support/Cards/{TarneebAi,TrixAi}.php` |
| The online flow of each game | `app/Support/Cards/{CardGame,TarneebGame,TrixGame}.php` |
| Seats, clocks, bots, Elo, limits | `app/Services/Cards/CardTables.php` |
| JSON shapes, validation, refusals | `CardPresenter`, `CardRequestRules`, `app/Exceptions/Cards/CardActionException.php` |
| API and pages | `CardController`, `CardPageController` |
| Realtime, sweep | `app/Events/CardTableUpdated.php` (`cards.table.{code}`, `cards.state`, version only), `cards:sweep` |
| Client | `_components/cards/`, `Games/Cards/`, `_lib/cardOnline.ts`, `Domain/cards/` |
| Tables | `card_tables`, `card_players` |

**Parity.** `tests/fixtures/tarneeb-parity.json` and `trix-parity.json` are
written by `_lib/tarneeb.parity.test.ts` and `_lib/trix.parity.test.ts` from
seeded games: 16 tarneeb rounds and two whole Trix sessions (alone and in
partnerships), mostly the computer's choices with some other legal ones mixed
in, plus refused attempts. At every step the fixture records the legal bids,
cards and contracts, what the computer would do, and what was done; at the end
the score. `tests/Feature/Cards/{Tarneeb,Trix}ParityTest.php` replays them in
PHP. Regenerate only when the rules change on purpose:
`UPDATE_CARD_PARITY=1 npx vitest run resources/js/Pages/Games/_lib/tarneeb.parity.test.ts resources/js/Pages/Games/_lib/trix.parity.test.ts`.

There is no chat between players, on purpose: it could not be moderated.

### Ludo and Barsis

«لودو» and «برسيس» are race games: pieces go round a board by dice or shells.
They run offline against the computer and online on the same table service as
the card games (`CardTables`, `card_tables`, `card_players`, `/api/v1/cards/{game}`):
same lobby, share links, seats, 30 s clocks with the computer taking over,
abandonment, sweep, Elo and pages. What differs:

- **Seats.** The creator picks `players`: Ludo 2, 3 or 4; Barsis 2 (one
  against one) or 4 (seats 0 and 2 against 1 and 3). `CardTable::seats()`
  answers the seat list; a table starts when they all fill. Two players take
  opposite colours or arms.
- **Dice on the server.** The actions are `roll` and `move` (`piece` is
  seat * 4 + piece, Barsis adds `index`, which thrown value). The client never
  sends a number: `LudoGame` and `BarsisGame` draw with `random_int`. The
  state is public (no hidden information), so `view()` is the whole state and
  `legal` carries `roll` and `moves`.
- **Results.** `totals` is progress per scoring unit (each piece's steps from
  base; a piece home counts 57 in Ludo, 84 in Barsis). The first to bring every
  piece home wins; the others are compared by progress for Elo.

**Ludo rules.** 52-square track, colour c starts on square 13c; a 6 to leave
base; another roll after a 6, but the third 6 in a row (`sixes` counts them)
passes the turn unplayed; landing on an opponent sends its piece home, except
on the eight safe squares (starts and stars); two pieces of one colour on any
other square guard it (no opponent may land there, all may pass); a
five-square home column and an exact roll to finish. The third six and the
guarded square follow Jawaker's published rules.

**Barsis rules.** A cross of four 3x8 arms around the kitchen. A piece enters
down the middle of its own arm, goes once round anticlockwise and back up the
same middle (83 steps). Six cowries, counted by mouths up: 2, 3, 4 move that
many and end the throwing; شكّة (0) 6, دست (1) 10 and a خال, بنج (5) 25 and a
خال, بارا (6) 12, each of those throws again (at most 12 throws). A whole
throwing sequence is one `roll`; the values form a pool the player spends one
at a time, in any order; what cannot move is dropped. The خال (one step) is the
only way onto the board. Captures send pieces off the board; the eight شيرة
squares (row 5 of each outer column, the third from the end, where a خال and
a دست bring a piece) are safe, and a piece may not land on a شيرة an opponent
holds. Exact count into the kitchen. With four players, a seat whose four
pieces are home moves its partner's. Seven-shell variants are not offered.

**Code.** Rules: `_lib/ludo.ts`, `_lib/barsis.ts` and their PHP ports
`app/Support/Race/{Ludo,Barsis}.php`; table adapters
`app/Support/Race/{LudoGame,BarsisGame}.php`. Client: `_components/race/` (see
"The boards (barsis and ludo)"), `Games/Race/Online.tsx`, `_lib/raceText.ts`.
`_lib/useOnlineTable.ts` (realtime, polling, due fetch, countdown) and
`_components/cards/OnlineRoom.tsx` (the seats before the start, the page around
the table) are shared with `Games/Cards/Online.tsx`.

**Parity.** `tests/fixtures/{ludo,barsis}-parity.json` are whole seeded games
written by `_lib/race.parity.test.ts`: after every action the state, the legal
moves and the computer's choice, with refused actions mixed in, plus every
position's board square. `tests/Feature/Race/RaceRulesParityTest.php` replays
them in PHP. Regenerate only when the rules change on purpose:
`UPDATE_RACE_PARITY=1 npx vitest run resources/js/Pages/Games/_lib/race.parity.test.ts`.

## 2. Layout

```
resources/js/Pages/Games/
├── Index.tsx                    # the games page: a window into every game (§7)
├── 2048/Index.tsx               # page shell (MainLayout, GameShell)
├── Arbaa/, Chess/               # Index (local + lobby), Online, Leaderboard, Player
├── Solitare/Index.tsx           # page shell
├── Tarneeb/Index.tsx            # page shell
├── Trix/Index.tsx               # page shell
├── Microbus/Index.tsx           # page shell
├── Kahraba/Index.tsx            # page shell
├── Siniyeh/Index.tsx            # page shell
├── _components/
│   ├── GameShell.tsx            # shared sub-page chrome: back link + title
│   ├── hub/                     # the windows of the games page, and «دست اليوم» (hub.css)
│   ├── GameMenu.tsx             # الإحصائيات / خيارات modals (jisr)
│   ├── HeaderButton.tsx         # the strip button shape "القوانين" uses
│   ├── HeaderPortal.tsx         # portals a game's buttons into that strip
│   ├── gameHeaderActions.ts     # the header-slot context
│   ├── SoundToggle.tsx          # mutes every game
│   ├── gameWorld.ts             # the world's classes, for dialogs
│   ├── GamePage.tsx             # a game with a world: this device, or its online lobby
│   ├── Game2048.tsx             # the page of a tray: menu, band, swipes
│   ├── soap/                    # its khan, tray, bars, shelf and ending (soap.css)
│   ├── Arbaa.tsx, Chess.tsx     # the two duels against the computer players or a friend
│   ├── duel/                    # what they share: a player, the three to beat (duel.css)
│   ├── arbaa/, chess/           # each one's board, end, lobby and online table
│   ├── Solitaire.tsx            # the page of a deal: menu, band, keys
│   ├── solitaire/               # its cards, orange trees and ending (solitaire.css)
│   ├── TarneebTable.tsx         # which tarneeb is on the table: 41 or the auction
│   ├── Tarneeb41.tsx            # سوري 41: bids, play and the pair's totals
│   ├── Tarneeb.tsx              # the auction game: seats, trick, bidding, hand
│   ├── Trix.tsx                 # the table: kingdoms, contracts, shed layout
│   ├── table/                   # the card table's parts, offline and online (players.css: faces and talk;
│   │                            # sideways.css: a phone on its side)
│   ├── match/                   # the end of a match: score, place, new match, picture
│   ├── cards/                   # the online lobby, waiting table and running table
│   ├── race/                    # the boards of ludo and barsis, offline and online
│   ├── Microbus.tsx             # the bus: which of its screens is open
│   ├── microbus/                # its seats, shelf, cars, album and ending (§5a)
│   ├── Tawla.tsx                # the café: which of its screens is open
│   ├── tawla/                   # the box, the dice, the café, whoever sits in it, the bill (§5b)
│   ├── Kahraba.tsx              # the house: which of its screens is open
│   ├── kahraba/                 # its rooms, sky, panel, front and ending (§5c)
│   ├── Siniyeh.tsx              # the sweets shop: tray, shelf, counter
│   ├── siniyeh/                 # its sweets, customers, crumbs and ending (§5d)
│   ├── start/                   # the guide and the level a game opens with
│   └── table.css                # the shared .sz-tbl stage
└── _lib/
    ├── cardDisplay.ts           # the large-card display preference
    ├── tarneeb41.ts             # سوري 41: bids, play, scoring (no React)
    ├── tarneeb41Ai.ts           # how the computer bids and plays it (no React)
    ├── tarneebWay.ts            # which tarneeb the player chose, kept on the device
    ├── trixWay.ts               # classic or كومبلكس, with a partner or alone, kept the same way
    ├── place.ts                 # the place at the gathering a win earns, and streaks
    ├── useMatchRecord.ts        # writes a finished match once, and says what it earned
    ├── useHandPlay.ts           # tap, tap again or drag to play a card
    ├── cast.ts                  # the computer players' names, by seat
    ├── banter.ts                # the moments worth a word (no React)
    ├── voices.ts                # the words: each player's own, the shared ones, the answers
    ├── useBanter.ts             # one line at a time, and the wait before they hurry you
    ├── useShownTrick.ts         # a finished trick stays, then goes to whoever took it
    ├── gameAudio.ts             # the audio context, the mute, the room and the limiter
    ├── gameSounds.ts            # what every game sounds like
    ├── samples.ts, soundBank.ts # its materials, worked out as numbers
    ├── soundWorlds.ts           # each game's scale, instrument and room
    ├── slaps.ts                 # which cards are slapped on the table
    ├── cardGames/
    │   ├── trick.ts             # shared trick-taking primitives
    │   ├── bidding.ts           # shared ascending auction
    │   ├── match.ts             # shared rounds / target scoring
    │   ├── hand.ts              # shared hand-evaluation primitives
    │   ├── avoidance.ts         # shared no-trump trick-avoidance round
    │   ├── foresight.ts         # how the hard players think ahead without looking
    │   └── shedding.ts          # shared domino layout (trix / fan tan)
    ├── engine2048.ts            # pure 2048 rules (no React)
    ├── use2048.ts               # one game and everything done with it
    ├── useSwipes.ts             # arrows, WASD and swipes
    ├── palette2048.ts           # the colour of every bar, and how large its number is
    ├── arbaa.ts                 # pure four-in-a-row rules, move links, computer player
    ├── duelMatch.ts             # a run of games between two sides: tally, sides, who is next
    ├── useArbaa.ts, useChess.ts # the state of a duel on this device (…Online.ts: online)
    ├── computerTurn.ts          # the computer's random 500–1500 ms pause (Chess, Arbaa)
    ├── solitaire.ts             # pure Klondike rules (no React)
    ├── solitaireDeals.ts        # the numbers of the deals that can be won
    ├── solitaireSolver.testing.ts # what found them; only the tests import it
    ├── daily.ts                 # the deal of the day, and days in a row
    ├── hubFacts.ts              # the one thing the games page says about each game
    ├── useSolitaire.ts          # one deal and everything done with it
    ├── useGlide.ts              # cards glide from where they were
    ├── clock.ts                 # seconds as a clock
    ├── tarneeb.ts               # tarneeb round engine + scoring (no React)
    ├── tarneebAi.ts             # tarneeb bidding and play heuristics (no React)
    ├── trix.ts                  # trix contracts, kingdom and scoring (no React)
    ├── trixAi.ts                # trix contract choice and play (no React)
    ├── trixLevels.ts            # the same at each level; tarneebLevels.ts for both tarneebs
    ├── describeTrix.ts          # what the live region says at the table
    ├── microbus/                # the bus: rules, words, street, horns and engine (§5a)
    ├── tawla/                   # the two games of the box: rules, players, watchers, words (§5b)
    ├── kahraba/                 # the house: rules, nights, words, sounds and radio (§5c)
    ├── siniyeh/                 # the sweets shop: tray, dealing, orders, words (§5d)
    ├── levels.ts, useStart.ts   # the level of a game, and its guide on the first visit
    └── scores.ts                # localStorage records
```

The `GAMES` registry is **not** in the page folder: `resources/js/Domain/games/games.ts` reads `resources/data/games.json` and attaches the icons, so the hub, the 404 page and a game's own chrome all agree. No PHP reader exists: the sitemap lists `/games/*` from the records in `resources/data/seo.json`.

`GameShell` is what keeps sub-games consistent: it renders the back link to
`/games`, the title block and the icon (the last two read from `GAMES` by the
page's `slug`), so a new game only has to supply its slug and its own board.

`Domain/games/PlayingCard.tsx` and `Domain/games/cards.ts` are the shared **card kit**: the card value,
the 52-card deck, the rank/suit labels and the pip geometry are game-agnostic,
and the component draws any card face or back from them. They are styled
entirely by the generic `.sz-card*` classes in `app.css`; a board supplies the
sizing context (`--sz-card-w`, `--sz-card-h-ratio`, `--sz-card-radius`) and
lays out its own piles. Solitaire was the first consumer; the trick-taking games
(tarneeb, trix) draw the same kit rather than restating a card.

Outside the page folder, `resources/js/Domain/games/` holds what the hub, the
three boards and the 404 page all draw from: `games.ts` (the `GAMES` registry,
built from `resources/data/games.json`), `cards.ts` (the card value, the deck,
the labels and the pip geometry) and `PlayingCard.tsx` (the card face and back).

`_lib/cardGames/` is the shared **engine kit** for trick-taking games: the
follow-suit and trick-winner rules (`trick.ts`), the ascending auction
(`bidding.ts`) and the round/target scaffolding with per-team or per-seat
scoring (`match.ts`). A specific game is a thin module on top — the deck and the
trick rules are the same whether it is tarneeb or trix; only the number of
tricks, the trump convention and the round's point value differ.

`_lib/tarneeb.ts` is the first such module: four seats in two partnerships
(`teamOf`), a 13-card deal, the 7–13 auction driving `bidding.ts`, the declarer
choosing trump, and trick-by-trick play driving `trick.ts`. A round is a plain
value and every transition returns a new one (`bid`, `pass`, `chooseTrump`,
`playCard`), so the table treats it like solitaire's `Deal`. Scoring is a single
exported rule, `tarneebScore(bid, declarerTeam, tricks, options)` — the contract
team scores the tricks it took when it reaches the bid. When it does not, it loses
the bid and the defenders score the tricks they took, so a total can go below zero.

**Conventions.** Tarneeb varies from table to table, so everything variable is
an option in `DEFAULT_TARNEEB`: `target` (41), the bid range (7–13), and the
kaboot numbers below. The scoring rule itself is a standalone function, so a
table that scores differently can swap it.

**Kaboot** is the whole hand. Bidding it (the maximum bid) and making it scores
`kabootMade` (26); failing it costs the declarer's team `kabootLoss` (16) while
the defenders score `kabootDefence` (2) times their own tricks. Either team that
sweeps all thirteen on a lower bid is paid its tricks plus a `sweepBonus` (3). The
doubles some tables allow are still not modelled.

`_lib/tarneebAi.ts` is the opponent, built on the shared hand reads in
`cardGames/hand.ts` (`power`, `groupBySuit`, `topSequence`). It is a small,
readable table policy — `estimateTricks` / `bestTrump` for the auction,
`chooseBid`, which never raises its own partner, `chooseTrump`, and `choosePlay`,
which wins a trick with the cheapest card that beats the table, dumps low while
partner is safe, and cashes an ace in a side suit when leading. It is pure, so
the same functions drive one opponent or all four seats; `tarneebAi.test.ts`
plays 200 AI-vs-AI rounds and asserts every one ends in thirteen tricks with a
legal score.

`_components/Tarneeb.tsx` is the table. Seat 0 is the player and the other three
are driven by `tarneebAi` through a timed effect, so a turn is followable. It
shows the four seats, the trick with the trump drawn large behind it, and the
player's hand fanned below, where only the legal cards are tappable. The whole
round is one `TarneebRound` value; the component only turns taps into `bid` / `pass` / `chooseTrump` / `playCard` and lets
`cardGames/match.ts` carry the score between rounds.

### سوري 41

The game most tables in Syria mean by tarneeb, and what `/games/tarneeb` opens
with (`TarneebTable.tsx`). The auction game above is one tap away in the options,
and it is the one the online tables play: the referee (`app/Support/Cards`) knows
no other. `_lib/tarneeb41.ts` holds the rules, and tables differ, so these are
the ones chosen:

- Four players, the opposite seats are partners, thirteen cards each. The last
  card dealt, the dealer's, is turned up for everyone (`round.flipped`) and the
  other suit of its colour is the trump of the round: hearts for a diamond, spades
  for a club, and back. The card stays in the dealer's hand. Some tables keep
  hearts as the trump for good; ours is the other common way. Nobody bids before
  the card has been seen (`FlipCard.tsx`).
- Everyone bids once, from 3 to 13, for the tricks they will take alone. There is
  no pass. The seat to the dealer's right bids first and leads.
- Whoever takes their bid or more scores its value; whoever falls short loses it.
  Extra tricks bring nothing. 3 and 4 are worth themselves, and from 5 up a bid
  is worth double (`bidValue`).
- Each player keeps their own total. A pair wins when one partner has 41 or more
  and the other is above zero. If both pairs get there in one deal, the higher
  sum wins, and an equal sum plays on.

## Trix (تركس)

The second game on the kit, and the first with more than one rule set in it. Four
players, no trump, and a session of **twenty deals** — four **ممالك** (kingdoms)
of five **طلبات** (contracts). Each kingdom is owned by one player, who sees the
deal and names each contract, leading it. Highest total wins.

  queens       البنات      avoid taking queens            −25 each
  diamonds     الديناري    every diamond taken            −10 each
  tricks       اللطوش      every trick (لطش) taken         −15 each
  kingOfHearts شيخ الكبة   whoever takes the king of hearts −75
  trix         التركس      shed onto a layout from the Jacks +200/+150/+100/+50

A deal stops with the trick that takes the last card that costs: شيخ الكبة once the
king is taken, البنات after the fourth queen, الديناري after the last diamond.
اللطوش and التركس always run to the end.

**الدبل** belongs to شيخ الكبة and البنات. Before the first card whoever holds the
king of hearts, or a queen, may double any of their own. Everyone says at the same
time, unseen, and the doubled cards are then shown together and stay open in their
hands. Whoever takes a doubled card pays twice its value, and the plain value goes to
the player who doubled it. A doubler who takes their own card back gives that value to
whoever led the trick, and pays only the plain value when the lead was theirs too. So
a deal still costs −75 or −100 in all, partners or not. The result names whoever doubled
each card, so a −150 and the +75 beside it explain themselves (`SettledDoubles`).

Two ways to play: **شراكة**, where opposite seats are partners and their scores
combine, or **فردي**, every player alone. Against the computer the start sheet asks
before the first match, the answer is kept on the device (`_lib/trixWay.ts`) and the
switch is in the options.

**كومبلكس** is the short match, offline only: `options.complex` gives a kingdom two
contracts instead of five (`contractsOf`), eight deals in all. In **الكومبلكس** every
trick costs −15 and all it holds at once (diamonds −10, queens −25, شيخ الكبة −75),
thirteen tricks are always played, and the deal costs −500 as التركس brings +500. The
king and the queens are doubled in one go; a double adds the plain value of the king
or the queen alone, so the queen of diamonds stays a diamond at −10. Hearts may be led
at any time. The rules are
[Jawaker's](https://blog.jawaker.com/trix-complex-rules/). The online referee knows the
classic match alone, and `trix-parity.json` is not touched by any of this.

In the middle of its four cards the table shows what the trick costs whoever has it
now (`trickCost`, `table/TrickCost.tsx`), doubles counted. The dearer it gets, the
larger and redder it is and the harder the next card comes down (`trickWeight` is the
card's `force`). The two cards above and below step apart for it; on a short table it
stands in the corner under the left card, on a phone on its side before the row. The
live region says the price with whoever took the trick.

Whoever was dealt the 7♥ in a first deal that is not played has the first kingdom,
and the next one passes to the right. A kingdom opens with its king on the table
(`Kingdom.tsx`), among those who had theirs and those who wait. After that the
crown stays on the king's name plate and on their face in the band.

- The four avoidance contracts reduce to `cardGames/avoidance.ts` (a no-trump
  trick round that records what each seat collects); the positive التركس contract
  is `cardGames/shedding.ts` (a layout that grows out from a pivot — the Jacks).
- `_lib/trix.ts` is the Trix-specific part: the contracts and their scoring, and
  the kingdom/session structure (`createGame` → `beginDeal` → `chooseContract` →
  `finishDeal`). A deal is dealt *first* and the king names the contract from it,
  as at a real table.
- Doubling is a phase of the deal (`phase: 'doubling'`): `asked` holds the seats that
  have yet to say, `doubled` the cards. `_lib/useDoubling.ts` shows them for two seconds
  (or until a tap), and `table/Doubling.tsx` draws the question, that moment and the
  marks on the other players' cards.
- `_lib/trixAi.ts` is the opponent: it names the contract its hand gains most from
  against an ordinary hand (`fit`), so the order changes with the cards (التركس opens a
  kingdom only on a hand without a two or a three), and plays each avoidance contract
  by ducking and shedding the penalty card, sparing a winning partner in coop; the
  التركس contract is shed by building the longest suit.
- `_components/Trix.tsx` is the table; it shares the four-seat table boundary
  with tarneeb (`.sz-tbl*`, formerly `.sz-tar*`), and shows the trick plus or the
  shedding layout in the middle.

`scores.ts` tallies both tarneeb and trix (`GAMES_MATCH_KEYS`). The conventions
in `_lib/trix.ts` use the common numbers; showing the twos to a partner in
التركس and redeal conditions are not modelled.

## The levels of the card games

`_lib/trixLevels.ts` and `_lib/tarneebLevels.ts` say how the computer plays at each
level, offline only. The level is the other side's: the reader's partner goes along
with it, but never below the middle (`partnerLevel`).

- **متوسط** is the player of the online tables (`trixAi.ts`, `tarneebAi.ts`,
  `tarneeb41Ai.ts`), unchanged, so the parity fixtures hold.
- **سهل** is the same player who misses the right card about one time in three. It
  never throws a card that costs on a partner who has the trick, never throws away
  شيخ الكبة by a slip and never touches a partner's trick in tarneeb. In 41 its bid is
  sometimes one off.
- **صعب** thinks ahead (`cardGames/foresight.ts`). It deals the cards it cannot see to
  the other seats, in a way that fits what everybody has seen: the suits a seat ran out
  of, the doubled cards that lie open, the flipped card, the bids. It plays the deal
  out from there with the middle players, once for every card it may play, and keeps
  its usual card unless another is clearly better. It never looks at a hand: a test
  swaps the hidden cards and asks for the same answer. A card takes it about 1 ms in
  Trix and 1 to 3 ms in tarneeb on a desktop, a bid or a contract about 10 ms.

How often a reader who plays like the middle player wins, measured over 100 to 3,000
matches each:

| | سهل | متوسط | صعب |
| --- | --- | --- | --- |
| Trix, alone against three | 49% | 24% | 1% |
| Trix, with a partner | 76% | 50% | 10% |
| كومبلكس, alone against three | 54% | 25% | 11% |
| كومبلكس, with a partner | 80% | 49% | 30% |
| سوري 41 | 90% | 50% | 39% |
| The auction | 73% | 48% | 33% |

A reader who thinks as far as the hard one wins one match in four alone, as everyone
does. Twenty deals leave little to luck, which is why the classic match is the hardest.

## Game worlds

A game that passes `world` to `GameShell` plays in its own colour: the page, the
header band, the dialogs and the game's own parts all take the eight colours of
`.sz-world--<slug>` in `resources/js/Domain/games/world/world.css`. A world looks
the same in every theme. Most are dark already; the three in daylight (Barsis,
Arbaa and Solitaire) have a second set under `[data-scheme='dark']`, the same
place at night, and a new light world needs one too. `.sz-world` redefines the shared tokens inside
itself (and restates the `--color-*` that `@theme` resolves on `:root`), so a
component needs no special case. A dialog opens outside the page's element and
reads the classes from `_components/gameWorld.ts`. `world.test.ts` holds every
text pair of every world, day and night, to 4.5:1.

In a world the header is one row on a phone: the title, then every action as a
round icon that keeps its name for screen readers (put a link's words in a
`<span>`, as `HeaderButton` does). When the title and the icons do not fit, the
icons take a second row. `ScorePortal` puts a game's score in the band under it;
pass `scored` when the score is there from the first screen, so the header keeps
its place and nothing moves when the game loads. The game itself runs edge to
edge. On a phone set to enlarge pages (a window under 17rem) the table keeps a
height it can be played at, and the page scrolls. On a phone held on its side the site
header goes too, and the title carries the way back to `/games`. No page under
`/games/` shows the site's popup or the install card (`isInGame` in
`Lib/routes.ts`): they would open over the hand. The statistics question is asked
in a game too, but in the middle of the screen before the first move
(`GameConsentDialog`), not as the card at the edge that lies on the buttons.

## The table (tarneeb and trix)

Both card tables, offline and online, are drawn by the same parts in
`_components/table/` on one stage, `.sz-tbl` in `_components/table.css`. The page
passes `fit` to `GameShell`, so the deal *is* the page: nothing scrolls. `.sz-tbl`
is a size container and every measure on it (cards, fans, plates) is a share of
the room it has, so one set of rules serves a 320 px phone and a wide screen.

- `TableParts`: the seats, the played cards and the player's hand. `TableTrick`:
  the four cards in the middle, swept to whoever took them. `Bidding`,
  `TrumpPicker`, `ContractPicker`: the choices. `TrickBar` (tarneeb) and
  `ContractBar` (trix): the score in the header band. `Lanes`: the التركس
  layout. `DealScores`, `WinBurst`: how it went. `TableMenu`: the one options
  dialog (totals, record, large ranks, trix's mode, a new match).
- `_components/cards/OnlineCardTable.tsx` draws the server's table with them, and
  `WaitingSeats.tsx` any game's table before it starts. A finished trick stays 1.3 s
  (`_lib/useShownTrick.ts`), or until the player taps anywhere on the table; the
  server waits longer before the next card.
- A played card flies from the hand, or from the finger that dropped it, to its
  place (`_lib/cardFlight.ts`).

**The computer players.** Four young men with a seat each: كرم (seat 0, online
only), هادي, مكدوس and نور (`_lib/cast.ts`). `table/Face.tsx` draws the head, the
eyes and the moods they share; `table/looks.tsx` what is each one's own, after their
profile pictures. A face is glad or sorry for a moment after something happens to
it. Offline they also talk:
`_lib/banter.ts` (cards) and `_lib/raceTalk.ts` (برسيس, لودو) read the last move
and list the moments worth a word, the most telling first, and `useBanter` says at
most one line in seven seconds. The words live in `_lib/voices.ts`: every player
has their own way of winning, losing and waiting, a few lines are anyone's, and a
famous last word gets an answer from across the table. `pickLine` starts with the
player's own unheard lines and keeps a line quiet for thirty minutes after it was
said, across visits (`sz-games-heard`): with nothing fresh to say, nobody speaks.
A new line goes in `voices.ts` under its moment and needs no other change. The
lines are for the eye only (`aria-hidden`): the live region already says what
happened. Online nobody talks, because every browser
would draw a different line. The reader may be a man or a woman, so no line and
no announcement depends on it.

**A phone on its side** has room for a wide table and no height. The `phone` and
`sideways` variants in `resources/css/app.css` put the header on one row there,
and `table/sideways.css` moves the plates to the top edge. Two classes on the
stage make room for what sits in the middle: `--open` (something wide, or a
result: the three plates share the top row) and `--bare` (no hand is held, so the
middle takes the whole table). Nothing may lie on top of anything else at any
size from 320x568 to 1440x900: a bubble, a name, a card and a result each have
their own place, and what is only drawn (the trump, the falling pieces) stays
behind the words.

**The end of a match** is one panel for every game against the computer,
`match/MatchEnd`: the score, the reader's place, a new match and شارك. The place
(`_lib/place.ts`) grows with wins on this device, from على الباب to راس الطاولة,
and is drawn as glasses of tea; two wins in a row or more also show the streak.
شارك opens the site's own `ShareImageDialog` with `ResultCard`, drawn in the
world's colours (`worldColours()` reads them as plain values, because the picture
is made outside the page). Nothing in the picture may move: `Face` takes `still`.
The panel is told in order (`--late` in `match.css`): the title, the last word of
the table, the score, the place, the buttons. During the match a bubble stands by
its player; at the end the last word belongs to the panel (`LastWord`).
Last of all, on a phone, comes the offer of the game as an app of its own
(`match/GameApp`, see [pwa.md](pwa.md#game-apps)).

**The Syrian way round.** The turn passes to the right, against the clock, in
both games, so the seat after the player's is drawn on the right
(`SEAT_POSITIONS` in `TableParts.tsx`). The engines count seats 0 to 3 and know
nothing of left and right. The words are the ones said at the table: الطرنيب is
the trump suit, a trick is an أكلة (لطش in trix), and a pass is باس.

## The start of a game

A game opens with its guide the first time on a device: `start/StartGuide` over
the table, with a few pictures made of the game's own pieces (`GuideSteps`), the
three levels of `_lib/levels.ts` and one button. Every step has its
number in the corner of its picture (`start/steps.css`, also for the three older guides),
so nothing that matters is drawn at the top right. A step can have names under it
(`below`), as the sweets have. The same steps are the first thing
in the rules. `useStart(slug)` reads what the device remembers
(`sz-games-guide-<slug>`, `sz-games-level-<slug>`) once the page is there. While it
is `held` nobody plays: pass that on to whatever moves by itself. The level is also
in the game's options (`ModeSwitch` with `LEVELS`). A level changes how well the
computer plays, or how hard the task is, never the rules the online referee knows.
A game with two ways to play has a guide for each (`useStart(slug, guide)`), and they
share the level. The statistics question may lie over the guide on a first visit; both
hand the focus on with `Lib/focusAfterDialog.ts`.
Where a level means nothing (two friends, the deal of the day) the row is left out
(`levelled`). The microbus, the house and tawla had a start of their own before and
keep it; so does Jisr, whose lobby explains the game. The officials quiz has no
levels, because its answers feed one shared average.

What a level is, and how it was measured:

| Game | Easy | Medium | Hard |
|---|---|---|---|
| Ludo, Barsis (`raceLevels.ts`) | the medium player, who half of the time moves whatever comes to hand | `chooseMove`, the player the online referee knows | weighs the whole board: in Ludo past the next throw, in Barsis over everything thrown at once |
| 2048 (`TRAYS`) | 5 by 5 places | 4 by 4 | 4 by 4 with a stone in the corner that nothing moves |
| Solitaire (`DEALS`) | 1,015 deals that the hints alone win | the 2,580 proven deals | three cards at a time from the stock, over the 2,046 deals proven that way |

Between two players, over 2,000 matches and more: in Ludo the easy level wins 21%
from the medium one and the hard level 60%; in Barsis 35% and 66%. Dice decide the
rest, and they are the same for everybody: a level never touches a throw. In the
two teams of Barsis the partner always plays at the medium level. A simple player
of 2048 makes 512 in every game on the wide tray, in half of them on the usual one
and in one of five with the stone. A careless player of solitaire, who does what the
hint says three times in four, wins 93%, 53% and 18% of the deals.

2048 and solitaire keep a run and a best for each level (`slotAt`): the medium one
under the keys from before there were levels, the others beside them.

## The boards (barsis and ludo)

`_components/race/RaceTable.tsx` is the whole board of both games, against the
computer (`RaceOffline`) and online (`OnlineRaceTable`): the players in its
corners, the throw, the pieces, and what the reader can do. Each game is its own
world and its own drawing: `BarsisCloth` is the embroidered cloth, stretched to
the room it has, with cowries (`Shells`) thrown on it; `LudoGlass` a window of
coloured glass with one die (`Die`). The styles are `race.css` (shared),
`barsis.css` and `ludo.css`.

- **Where things are.** `_lib/racePlan.ts` turns a square into a spot on the
  drawing, in parts of its size. `_lib/raceView.ts` turns the board so the viewer
  always has the bottom right corner, and says which pieces each seat plays.
  Pieces differ in shape as well as colour.
- **Motion.** The rules answer at once; the board catches up. `useRaceMotion`
  holds the state before and after, and `settled` is true once the throw and the
  walk between them (`_lib/raceMotion.ts`: how long, along which squares) have
  been shown. Nobody acts before that: not the reader, not the computer. A tap on
  the table skips to the end of it. States that arrive online while the board is
  still moving wait their turn, the newest three at most, and a tap jumps to the
  last. With reduced motion the pieces stand where they belong at once.
- **What to do.** A piece that can move stands in a ring of light, and where it
  would land is marked. A tap within 44 px counts, since a square is narrower than
  a finger. When there is only one thing to do the board does it after a moment.
  In barsis the thrown values are keys, each value once with how many are left:
  the picked one is played next.
- **Keyboard and screen reader.** Whole matches can be played with Enter alone:
  focus goes from the throw to a piece that can move and back, and waits on the
  board (`data-focus-rest`, see `_lib/useFocusRescue.ts`) while the others play.
  Every throw and walk is read out, the reader's own too, since the board plays an
  only move by itself. A seat the computer has taken over offers only the way back.
- **The opening.** A new match lays the board out once (`opening.css`): the cloth
  unrolls or the glass lights up, then the pieces land. `RaceTable` replays it when
  its `match` changes.
- **The line in the header** has a piece for every player, as far along as their
  four are together.
- `RaceMark` is drawn in one colour for the picture of the result; nothing in
  that picture may use a gradient by `url(#id)`.

## The duels (four in a row and chess)

Two players face each other over a board on one stage, `.sz-duel__stage`
(`_components/duel/duel.css`): on a phone the reader sits under the board and the
other player above it; on a wide screen each has a side. `--board` is the board's
size, worked out from the room that is left, so nothing scrolls.

- **The three to beat.** Against the computer the reader meets Makdous, then
  Hadi, then Nour (`_lib/duelMatch.ts`). Whoever loses gives up the seat to the
  next, `RivalTrack` in the header marks them, and the reader changes sides after
  every game. A press on any of the three faces calls that player to the board: the
  game goes on against them, and after a result a new one starts. The computer plays at the chosen level whoever sits there. They
  talk as at the other tables (`arbaaTalk.ts`, `chessTalk.ts`).
- **«الأربعة تربح»** is a tin of sweets: برازق against غريبة (`arbaa/Disc.tsx`).
  The sweet to play waits over the column under the pointer or the focus, then
  falls behind the front of the tin (`TinFront`). The lid comes off when the page
  opens (`TinLid`) and the tin empties before a new game.
- **Chess** is an inlaid Damascene box: `MosaicFrame` draws the frame with the
  names of the files and ranks in it. What each side has taken lies beside its
  name (`Taken`), and `MoveStrip` steps back over the moves, during a game and
  from its result (`useReview`).
- `duel.css` and a game's own `table.css` may load in either order, so a game's
  layout rules name both classes (`.sz-duel__stage.sz-chess-table`).

## Sounds

Every sound is worked out in code, so there is no file to load and none to
license. Four files, from the ground up:

- `samples.ts`: recordings as numbers for two ears, no audio context: `struck`
  (wood, glass, tin, a drum: each rings at its own overtones, and every overtone
  is two that beat against each other), `plucked` (a pair of oud strings and the
  bowl that answers them), `rushed` (paper, cloth, a lid) and `murmured` (one
  syllable of a mumble). The tests measure them: in tune, silent at the end,
  never too loud. One is worked out the first time it is heard, so keep it
  cheap: an oud note is the dearest, at about 10 ms.
- `soundBank.ts`: what the games are made of, by name (`cloth`, `shell`,
  `sweet`, `chessman`…). What is hit or slid has `TAKES` recordings, one picked
  at random, so two cards in a row are two cards; the first is exactly in tune.
  Strings and bells have one for every few semitones and play faster or slower.
- `soundWorlds.ts`: every game's own place: its scale, the instrument that
  carries its phrases, what its buttons are made of, and the room.

  | Game | Scale | Instrument | Room |
  | --- | --- | --- | --- |
  | Tarneeb | rast | oud | a café |
  | Trix | nahawand | oud | a café |
  | Barsis | bayati | oud | a courtyard |
  | Ludo | ajam | glass bells | a glass hall |
  | Four in a row | ajam | a music box | a small shop |
  | Chess | hijaz | a low oud | a study |
  | Solitaire | kurd | oud | a courtyard |
  | 2048 | rast | a music box | a stone khan |
  | The microbus | bayati | a bell | a small room |
  | Tawla | rast | oud | a café |
  | The power is back | hijaz | a music box | a flat |
  | The sweets shop | ajam | a bell | a small shop |

  A game that is not in the list is heard at the card table. A loss is always
  told in saba, the scale of sad songs.
- `gameSounds.ts`: what happens in a game, as notes of those materials.

`playSound(sound, moment)` plays one, and `useSoundOn(trigger, sound, moment)`
plays it when something on the table changes; it stays silent for what was
already there when the page opened. The moment is what the sound answers to:
`value` (each trick of the reader's side is a note higher, each square of ludo
the next note, a six rings), `force` (a card that cuts or ends the hand is
slapped, `slaps.ts`; a king is set down harder than a pawn) and `pan` (where on
the table it happened). Pitch and loudness vary a little every time, and a sound
heard many times in a row grows softer. `GameShell` enters the game's place with
`enterSoundWorld`; the opening of a board and the four of a line are timed with
their animations, so change both together.

The computer players are heard too: `playWords` mumbles as long as the line in
the bubble, in that player's own voice, rising for a question. No words are
spoken.

The microbus has more to say than a table: its horns, engine, cassette and hen are
made in `_lib/microbus/`, and leave through the same desk and the same mute. So do
the relays, motors, crickets, radio and shouting street of the house, in
`_lib/kahraba/`.

Nothing sounds before the player's first tap or key, as browsers require
(`wakeOnGesture`; a finger counts when it lifts, not when it lands). A sound asked for
just before, or while the phone is still waking, waits up to a second for it
(`whenAwake`). The games page listens too, so a game opened from there is heard from
its first card. One
button in the header mutes every game, and the choice is kept on the device
(`sz-chess-muted`: chess had sounds first). A sound is never the only sign of an
event. Everything leaves through one desk (`gameAudio.ts`): a little more low and
high, a compressor that holds many sounds together, and a soft ceiling.

A few of them are felt too: the sounds in `TOUCH` also give a short tap of the
phone's motor where the browser has one (Android), under the same button.

## The header strip

Every game's buttons live in one strip in `GameShell`, rendered through the shared
`_components/HeaderButton.tsx` (icon + label on one line, the shape "القوانين"
uses). A game that owns its state portals its buttons in with
`_components/HeaderPortal.tsx`.

On phones the rules and the focus toggle sit beside the title and the game's own
buttons take the row below, set tighter when there are four. A game with a world
has them all on the title's row.

The strip also carries a **focus mode** toggle. Focus mode has to hide the
navbar, which is a sibling of the page, so the state lives in
`ConditionalLayout` and is provided through `Contexts/FocusModeContext`; `GameShell`
reads it to drop the back link and the title and to grow from
`h-[calc(100svh-4rem-1px)]` to `h-[100svh]`. The strip and the game stay.

## Records

`_lib/scores.ts` keeps everything device-local in `localStorage` under
`sz-games-*` keys, in two shapes:

- **A best record** — one number, for a run game. `recordResult('2048', score,
  'higher')` and `recordResult('solitare', seconds, 'lower')` keep the best, and
  `readRecord` reads it.
- **A match tally** — `{ played, wins, losses, draws, streak }`, for a match game.
  `recordMatch('tarneeb', 'win')` returns the updated tally and `readStats`
  reads it; the value is JSON with a `v` field so the shape can migrate.

`sz-games-heard` is neither: it remembers when each line of the computer players
was last said (`readHeard`, `writeHeard`). `sz-games-daily` keeps the days whose
deal was finished, with the time (`_lib/daily.ts`).

A game declares which shape it uses by which key map it appears in
(`GAMES_RECORD_KEYS` or `GAMES_MATCH_KEYS`). Without a browser both reads come
back empty and writes are swallowed, so SSR and private mode are safe.

## 2a. Tests

The pure libraries are tested with Vitest (a JS runner alongside the Pest suite):

```
bun run test:js        # vitest run
bun run test:js:watch  # vitest
```

Tests live beside the code they cover (`Domain/games/cards.test.ts`,
`_lib/solitaire.test.ts`, `_lib/cardGames/*.test.ts`) and run in a plain Node
environment — no DOM, no browser — because the rules carry no React.

## 3. Adding a game

1. Add an entry to `resources/data/games.json` and its icon to `GAME_ICONS` in
   `Domain/games/games.ts` (slug, title, `comingSoon` if not playable yet,
   `external`/`href` if it lives elsewhere).
2. Add a route in `routes/web.php` returning the new Inertia component.
3. Add `Pages/Games/<Slug>/Index.tsx` wrapping its board in `GameShell`, passing
   the registry slug.
4. Add the icon to `resources/data/project-icons.json` following the house
   style (32×32 viewBox, light/dark Tailwind colour pairs, one
   `hsl(var(--primary))` accent), name it in
   `Components/Icons/ProjectIcons.tsx`, and let `projectIcons.test.ts` check the
   paint tokens it lists.

The game then appears under «ألعاب أخرى» on the games page, with its badges, and
the back navigation works. To give it a window there, add its world, a scene in
`_components/hub/scenes.tsx` and its place in `WORLDS` in `Index.tsx`.

## 4. 2048

In a soap khan of Aleppo: a lamp, a wooden tray, and bars of laurel soap. Soap is
pale when it is poured, green while it is fresh, and gold, then brown, as it
ages, so a higher number is an older bar.

- **Rules live in `_lib/engine2048.ts`**, without React. They are given the tray they
  play in (`Tray`: its side, and the place of the stone). The board is a flat
  `Tile[]`, not a matrix: each tile carries a stable `id`, which is what lets
  a slide animate (same element, changed `transform`) rather than snap.
- **`use2048` keeps the game**: the tray, one step back, the score and the best.
  A new tray is laid in an effect, never while rendering: random bars laid on the
  server could not match the ones in the browser.
- **One move waits.** A push that comes before the last slide has landed is kept,
  and a newer one takes its place. The tray never blurs, and always does what was
  asked for last.
- **Input** (`useSwipes`): the arrows, WASD by the place of the key (so they work
  on an Arabic keyboard), and a swipe or a mouse drag anywhere on the yard. The
  move is made as soon as the finger has gone far enough, not when it lets go.
- **2048 is told once.** `past` (saved as `keepPlaying`) stops the ending from
  opening again on the next move. When the bar that makes 2048 also fills the
  tray, no way on is offered. A tray with no move left is over; one step back is
  still open.
- **The shelf** under the tray holds the five highest bars there are to make, up
  to 2048 first, then always one more than the highest so far.
- **Colours are fixed** (`palette2048.ts`). `palette2048.test.ts` holds every
  number to 4.5:1 on its bar, and every bar apart from the next one and from an
  empty place. Bars from 128 up carry the wreath of the soap maker, open at the
  number's line.

### 4.1 Animation

Everything in the tray is measured in `--u`, a hundredth of its width, so it is
one piece at any size. A bar has a `--u` of its own, by how many stand side by side
(`--n`), so it is drawn the same in every tray. Three rules hold the movement together:

1. **Bars are placed with `transform`, never `left` or `top`.** A bar keeps its
   element from move to move, so a move is one change the browser can animate.
2. **The coloured face is a child of the placed cell.** The slide and the swell
   both need `transform`; a swell on the cell would undo the slide.
3. **The face is keyed on `Tile.merges`, the cell on `Tile.id`.** A bar that
   merges twice in a row keeps its id and its `merged` flag, so only a new face
   plays the swell again.

`move()` also returns the bars it **absorbed** and where the ones that ate them
landed. They stay for one slide under the others, then go. `--slide` in
`soap.css` goes with `MOVE_GAP_MS` and `GHOST_MS` in `use2048.ts`; change them
together. Reduced motion turns all of it off.

## 5. Solitaire

Klondike draw-one, in the yard of a house in Damascus: blue tiles, morning
light, and four bitter orange trees. Each suit is a tree and each card home is an
orange on it, so the state of the game can be read from across the room.

- **`Deal` is an immutable value** (`_lib/solitaire.ts`). Every rule function
  returns a new `Deal`, or the same object when the move is illegal, so callers
  can compare.
- **Only deals that can be won.** `_lib/solitaireDeals.ts` lists 2,580 numbers
  below 4,096; `dealNumbered(number)` gives the same cards for a number on every
  device. `solitaireSolver.testing.ts` found a way through each of them, and
  `solitaireDeals.test.ts` asks it again for a sample. Beside them stand the ones that
  forgive the most, and the ones it also got through by threes (`Deal.by`), where
  only some cards of the stock ever come to the top (`topsToCome`). Changing `seeded`,
  `shuffle` or `createDeal` changes every deal, so the list must be made again.
- **`useSolitaire` keeps a run as its steps.** The save is the number and the
  steps; `resume` plays them again and refuses a save with anything in it that is
  not a legal move. Undo drops the last step. The clock starts with the first
  move and stops while the page is hidden.
- **The deal of the day** (`_lib/daily.ts`) is the same for everybody, by the
  date in Damascus, one card at a time whatever the level. The days it was finished are kept in `sz-games-daily`, and
  days in a row are counted from there. It has its own save, so going to it and
  back loses neither deal.
- **A tap sends a card to its best place** (`bestPlace`: home, then another card,
  then an empty column), and a second tap tries the next place. A drag puts it
  where the reader wants: the pile the held card covers the most, of those that
  take it.
- **The hint** (`hintFor`) shows a move that gets somewhere, or the stock, or
  says there is no clear move. It is a rule of thumb, not the solver.
- **When every card is face up** (`isSettled`) the hint key becomes a key that
  sends the rest home by itself.
- **Everything is measured from the yard** (`.sz-solo`, a size container; the
  lengths are declared on `.sz-solo__yard` inside it). The step between the cards
  of a column shrinks as the column grows, so nothing scrolls. A wide screen puts
  the trees on both sides, and a phone on its side puts the stock on the left and
  the homes on the right, each with a key under it.
- **Ranks and suits stand in one strip** at the top of a card, because that strip
  is all a covered card shows.
- **The keyboard goes on from the card it moved.** A card that changes piles is a
  new element, so the board gives it the focus back.
- **The cards are `dir="ltr"`** even though the page is RTL: a deal is read left
  to right.

## 5a. The microbus (ورا الشوفير)

The seat behind the driver of a Syrian microbus. Passengers hand their fare
forward, and the player hands the change back.

- **The rules** (`_lib/microbus/ride.ts`) know nothing of a screen. `Ride` is
  ticked with the seconds that have passed and is told what the player touched;
  what happened is in its events, which `take()` empties. `money.ts` decides
  which payments a fare allows: never a change of 5 or 15, because no notes of
  the new lira make them. `chance.ts` is where a test puts its own numbers.
- **One more thing a line.** A line is one governorate, and `paceOf(line, level)`
  in `levels.ts` says how it goes. After the first line of «عالرايق», which is
  practice, each brings something new: stops, a hen on the loose, sleepers,
  bumps. The other two levels start further on. Nothing new comes while the
  player is busy (`busy`), as long as the line brings one thing at a time.
- **Three mistakes** and the driver puts the player off: a passenger who waited
  too long, or change that was too much. Too little costs only time. A line that
  is finished, or ten right in a row, gives one back.
- **`scene.ts` stands between the ride and the page**: what people say, what is
  heard, what flies and what is being taught, on one clock. `useRide` runs it and
  stops it behind a dialog or when the page is hidden. A line of talk is never
  something the player must understand; that is said plainly.
- **The words** are in `writings.ts` (what is painted on cars; honk at one to
  keep it in the album) and `talk.ts` (what is said in the bus). Both leave out
  politics and insults. A writing carries its own width in pixels, so
  a new one is measured first.
- **The street is one canvas** behind everything (`painter.ts`, `street.ts`,
  `landmarks.ts`, `light.ts`), with something everybody knows of each governorate
  at its end and its own hour of the day. People, seats, notes and every button
  are elements over it, so the keyboard and a screen reader reach them.
- **Keys**: 1 to 6 for the notes, Escape for the open hand, H or space for the
  horn.
- **Three sheets of style**: `microbus.css` (the bus), `shelf.css` (the shelf
  with the notes) and `sheets.css` (the start, the album, the end). The page is a
  size container named `bus`; a low, wide one puts the shelf beside the seats.

## 5b. Tawla (طاولة الزهر)

A backgammon box in an old café. The computer sits across it, and two old men
watch: أبو صطيف and أبو حمدو. Each is sure of what to play, and only one of them
understands the game. Which one is drawn at the start of every match and told on
the bill at its end.

- **Two games in one box** (`_lib/tawla/board.ts`). In محبوسة a lone checker is
  held under the rival's until the rival leaves; in فرنجية it is hit and starts
  again. Both count points from the side of whoever plays, 24 down to 1, so one
  set of rules serves the two sides: `across(point)` is the same point seen from
  the other side. Nothing leaves the board while a checker of that side is held.
- **Both dice are played when both can be**, and the larger when only one can.
  `movesFor` offers only the moves that keep this true; `turnsFor` gives every
  whole turn, once for each board it leaves.
- **A match is to three glasses of tea.** A game is worth one, and two when the
  loser took nothing off (مارس) or, in محبوسة, when the last checker at the start
  is held (`wonBy`). The winner of a game begins the next.
- **The computer** (`players.ts`) scores a board by what a player looks at: who is
  ahead, who stands alone and how many throws reach them, who is held, which
  points are closed. What each counts for is in `weights.ts`, learned from games
  the computer played against itself. «معلّم» also tries the answer to each of the
  thirty-six throws for its four best turns. The two easier levels see the same
  with a blur. `players.test.ts` checks that «عالبركة» beats chance and «لعّيب»
  beats «عالبركة». «معلّم» thinks too long for a test: measured by hand, it won 79
  of 91 games of محبوسة and 133 of 185 of فرنجية against «لعّيب».
- **Advice** (`advice.ts`): the one who understands points at the best turn, the
  other at one of the worse half. A tap on either plays it. The bill counts how
  often each was heeded.
- **`match.ts`** is a match as one value that never changes in place, so a move is
  taken back by going to the value before it. `useTawla.ts` is the only clock:
  the dice, the pauses of the computer, the talk and the sounds hang on it.
- **The words** (`talk.ts`, `remarks.ts`): `remarksOn` says what there is to say
  about a move and how likely it is; `talk.ts` has the lines. أبو صطيف talks as in
  Damascus and أبو حمدو as in Aleppo. No line comes back
  while others are unheard. Dice are called as in every café, «شيش بيش», in
  `dice.ts`.
- **The board** is a drawing under twenty-four buttons, each named with its number
  and what stands on it. A checker moves by a tap and a tap, by two taps on it (the
  larger die), by dragging, or from the keyboard. Every length is in `--c`, the
  width of a checker, which follows the room there is: the café stands over the
  board on a phone and beside it on a wide screen (`tawla.css`).

## 5c. The power is back (إجت الكهربا)

A Syrian flat at night, cut open. The power comes for a time nobody knows, and
the family needs the washing machine, the water heater, the iron and the rest
before it goes again.

- **The rules** (`_lib/kahraba/house.ts`) know nothing of a screen, as the
  microbus's do not: `House` is ticked with seconds, told what the player touched,
  and `take()` empties its events. `things.ts` says what each thing draws and how
  long it needs. What is plugged in stays plugged in when the power goes, and
  keeps what it has done; only the kettle cools.
- **The breaker holds ten amps.** More than that for a moment and it falls, pulls
  the last plug out and is too hot to lift for a while. The neighbour's cable is a
  plug like the others, and he goes home without it.
- **A night is a list** (`nights.ts`). `leastTime` works out the shortest time it
  takes, and the tests hold every night to be longer than that. The game has no
  last night: it gets shorter until the candles are gone, so on the two harder
  levels a late night can ask for more than the light it gets. The moon crosses the
  sky towards the cock on the roof, and is the clock.
- **One more thing a night.** `NEWS` in `levels.ts` is the order: the breaker, the
  iron that burns, the lift, the water pump that needs the town's water, the
  battery, the strong current, the neighbour's cable, the dryer. The first night
  of «تلاتة بتلاتة» is practice; the other two levels start further on.
- **Three candles.** One goes out for a night that ends too early, for something
  that burnt, and for whoever was left in the lift, which happens only on the two
  harder levels. The neighbour can bring one back. A night with something burnt
  still ends when the rest is done, without the cheer.
- **The record is kept as it grows**, so a house that is left in the middle does not
  lose it.
- **`player.testing.ts` plays it**: a usual person with slow hands, through many
  seeded games. The tests ask that the first level lasts long and that the last is
  hard and still possible, so change a number and run them.
- **`scene.ts` stands between the house and the page**, and `talk.ts` holds what
  the family says, by occasion. Each occasion goes through all its lines before
  one is said again. They leave out politics, insults and names of makers, and
  speak to the player in the plural.
- **Ten neighbours, one from each side of Syria** (`neighbours.ts`): what each says
  at the door is in the words of his own town, and he pays for the cable with its
  dish. All ten come before one comes back. The dishes are kept, and stand on the
  table at the end of a game.
- **Everything is elements and SVG**, with no canvas: a thing is a button only
  while the family needs it. `useHouse` writes the few numbers that change on each
  frame as custom properties, and React draws again only when the view changes.
- **Keys**: 1 to 9 for the needs in the order of the bar, B for the battery, C for
  the neighbour, space for the switch.
- **Sheets of style**: `kahraba.css` (the stage), `rooms.css`, `art.css` (what
  moves in the drawings), `sheets.css` (the start, the card, the end), `how-to.css`
  and `facade.css` (the front of the house). The page is a size container named
  `kah`.

## 5d. The sweets shop (صينية الحلو)

A block puzzle on an enamel tray of eight by eight. Three pieces wait on the shelf;
a full row or column is a box and leaves the tray; when nothing on the shelf fits,
the game is over. Three ways to play (`Mode` in `_lib/siniyeh/game.ts`):

- **`shop`**: two customers stand at the counter, each with an order
  (`orders.ts`): so many of one sweet in a line, so many different ones, or two
  lines at once. A line that is what somebody asked for counts double and goes to
  them. A line is one box for one customer, so two
  at once are not shared (`served`). There is no clock and nobody is ever angry. About half of the pieces are of
  a sweet somebody waits for.
- **`classic`**: the bare puzzle, with plain blocks and no customers.
- **`today`**: thirty pieces, the same in the same order for everybody, by the date
  in Damascus (`today.ts`). They are dealt to `player.ts`, which puts every one of
  them down, so it can be done. No step back here, and the level changes nothing.

- **The dealing is fair** (`deal.ts`): three pieces are only dealt when some order of
  them, in some places, puts all three down. Full lines leave at once, so three
  single cells always fit and a deal is always found.
- **The levels** change which pieces come and what an order asks for. Easy looks at
  four threes and takes the one that closes most lines; hard looks at three and
  takes the one with the fewest places. Measured over 100 games each with a player
  that is often a little wrong: 169 pieces on easy, 85 on medium and 29 on hard in
  the shop, and 131, 71 and 26 in the classic. `siniyeh.test.ts` holds the order.
- **Points**: a cell is one, a line ten, two at once thirty, three sixty, times the
  combo (up to ten), times two for each customer served. A combo survives two pieces
  without a line. An empty tray is 200 more.
- **The tray is worked out twice**: as cells for the page, and as two numbers of 32
  bits (`Bits` in `tray.ts`) for everything that has to be looked through.
- **A piece moves** (`useAim.ts`) by dragging, by a tap on it and a tap on the tray, or
  with Enter, the arrows (from one place it fits to the next) and Enter. A finger
  hides what is under it, so the piece hangs above it. The piece under the finger is
  moved without React.
- **For whoever plays by ear** the tray is also a hidden table (`TrayTable` in
  `Tray.tsx`): what lies in every cell, by the same rows and columns that a picked
  piece names.
- **What moves** answers to one value, `effect`, the result of the last piece: the
  wave through the cells, the jolt and the crumbs (`Flash.tsx`, with one canvas in
  `sparks.ts` that sleeps when nothing flies), the box on its way to the customer
  (`Flight.tsx`), and the rest in `siniyeh.css` and `shop.css`. `--heat` is the
  combo: the light behind the tray and the glow of its rim. The shutter covers the
  shop until the guide is read, and every opening animation waits for it.
- **The customers** (`words.ts`, `looks.tsx`) are nine women and nine men, by turns,
  from every governorate and from around the corner, each with lines of their own.
  What they want is always drawn in the bubble; what they say is only for fun.
- **The dictionary** (`dictionary.ts`, `Dictionary.tsx`) says what their words mean and
  where in Syria they are said, on a small map from `atlas-map.json`. It opens with
  «القاموس» or with a tap on a customer, at their own town, and is loaded only then.
  A new line with a word of one town needs its meaning there; `dictionary.test.ts`
  refuses a word that nobody says.
- **A step back is not a new chance**: the seed of what comes next is part of the run
  (`Run.seed`), so a piece taken back and put down again brings the same three. A
  customer is served only once they stand at the counter (`seen`).
- **Kept on the device** (`kept.ts`): one tray for each way to play, under
  `sz-games-save-siniyeh`, checked cell by cell when it is read, and one best score
  for each way and level (`siniyeh-shop-easy` …).

## 6. Storage

Device-local only, under the `sz-games-record-<slug>` localStorage keys
(`scores.ts`). There is no account sync and no migration: guests and logged-in
users share one store, and clearing site data clears the records. The keys are
namespaced away from `sz-muslim-*`, which is the only family the login
settings-sync engine walks. `recordResult(slug, value, compare)` takes
`higher` (2048's best score) or `lower` (solitaire's best time) and reports
whether the run set a record, so the UI can say so. The microbus has a record for
each of its levels, and keeps the city, the level, the album and what the player
has learned under `sz-games-save-microbus`; `readKept` takes a value it does not
know for a new one. Tawla keeps its two games, the rival, the level and a match
that was left under `sz-games-save-tawla`. A match is kept between two throws and
at the end of a game, so a turn left in the middle is thrown again. The house does the
same with `kahraba-0` to `kahraba-2` and `sz-games-save-kahraba`, where the dishes
of the neighbours are too.

## 7. The games page

`/games` shows each game as a window into the place it is played in. A tile takes
its colours from the game's world and its picture from the game's own pieces, so
it changes when the game does.

- **The scenes** (`_components/hub/scenes.tsx`) are drawn with the same
  components as the tables: `PlayingCard`, `Face`, `BarsisCloth`, `LudoGlass`,
  `ChessPiece`, `Disc`, `OrangeTree`, `SoapPicture`. The microbus's street is made
  of pictures (`public/assets/games/microbus`), since its drawings are too heavy
  to load for a tile. The café of tawla is the one of the game, with its lamps still.
  The house and street of `kahraba` and the customers of `siniyeh` are pictures too. They are `aria-hidden`; the
  link is named by the title and what the device knows.
- **Every length in a scene is in `cqw` or `cqh`** of its window, so it is the
  same picture at any size. The name stands on a solid sill under the window:
  nothing is written over a picture.
- **The layout** (`hub.css`) is two columns on a phone and four from 48rem, in
  rows of one unit. A short tile is two units and a tall one four, and the
  microbus and the sweets shop cross the page, each on a street of its own. Tawla crosses it on a phone and
  is half of it from 48rem. The order in `WORLDS` is the one in which they close
  without a gap.
- **What the device remembers** (`_lib/hubFacts.ts`) is one fact a game: a saved
  run to go on with, or else the wins, the best score or the best time. A game
  nothing is known about says nothing. It is read after the page has mounted, so
  the server and the first render agree.
- **«دست اليوم»** is the first tile. Its trees fill up when today's deal is
  finished, and then it shows the time; days in a row are counted from
  `sz-games-daily`.
- **A tile grows into its game.** `openWorld.ts` asks Inertia for a view
  transition and gives the tapped tile the name `.sz-world--page` has in
  `world.css`. With reduced motion, or in a browser without view transitions,
  the page simply opens. It also brings the code of the game together with its
  data, not after it: when a mouse rests on the tile, or with the tap. A finger
  that scrolls past downloads nothing.

## 8. Discovery

`/games` is one entry in `resources/data/site-modules.json` (the catalogue
behind `Lib/siteLinks.ts`), so it appears in the homepage app grid and the
navbar mega menu like every other tool (a single `/games` link — the hub, not
each game). The sitemap lists `/games` and each routable game from its record in
`resources/data/seo.json`, so a new game needs no sitemap edit.

---

## Officials quiz (وجوه الدولة)

`/games/officials` is a face quiz on Syria's current ministers, governors and
presidential advisors. The full challenge has four rounds (`ROUNDS` in
`Pages/Games/_lib/officialsQuiz.ts`): portfolio (8 questions), governorate (6),
role: minister, governor or presidential advisor (5), and name (6). Each round
can also be played alone (up to 10 questions).

Answers and completed runs are recorded anonymously via
`/api/v1/games/officials/{stats,answer,result}` (`OfficialsQuizStats`):
- `officials_quiz_question_stats` stores per-question `(mode, round, official_slug)` correct/wrong counters.
- `officials_quiz_mode_stats` stores per-mode completed run counts and score sums.

The results screen compares the player's score against the community average for
the mode (and per round in the full challenge), opens a BrandShareFrame PNG
share card via `ShareImageDialog` (`OfficialsShareCard`, 9:16 story or 1:1
square in light/dark), and links every missed face to its `/govtcvs/{slug}`
page.

The pool is not a copy. `OfficialsQuizPool` reads every `current` tenure
(no `ended_at`) of tier `minister`, `governor` or `advisory` whose official is
published and `in_office`, and keeps a person once, classed in that order.
A minister's answer is the role title without «وزير/وزيرة»; a governor's is
the canonical governorate name from `Facts::governorateByAnyName()`; an
advisor counts only when the post is in the presidency (`other-presidency`, or
the title or institution names رئاسة/رئيس الجمهورية). People without a
portrait are left out. So an appointment or a replacement in `/govtcvs`
reaches the game on the next page load. The best full-challenge percentage is
stored on the device (`sz-games-record-officials-best-percent`).

