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
| GET | `/games` | `Games/Index` | Hub; renders the tile grid from `GAMES` |
| GET | `/games/arbaa` | `Games/Arbaa/Index` | Playable (الأربعة تربح, four in a row: two players on one device or by a shared link, against the computer, or online) |
| GET | `/games/arbaa/play/{code}` | `Games/Arbaa/Online` | One online game, props `{game}` (`ArbaaPageController@play`; 404 for an unknown code; noindex) |
| GET | `/games/arbaa/leaderboard` | `Games/Arbaa/Leaderboard` | The top 100 rated players, props `{players}` (`ArbaaPageController@leaderboard`; indexed) |
| GET | `/games/arbaa/players/{handle}` | `Games/Arbaa/Player` | A player's profile and last 20 finished games, props `{player, recent}` (404 for an unknown handle; noindex) |
| GET | `/games/chess` | `Games/Chess/Index` | Playable (شطرنج: two players on one device, against the computer, or online; `?mode=online` opens the lobby) |
| GET | `/games/chess/play/{code}` | `Games/Chess/Online` | One online game, props `{game}` (`ChessPageController@play`; 404 for an unknown code; noindex) |
| GET | `/games/chess/leaderboard` | `Games/Chess/Leaderboard` | The top 100 rated chess players, props `{players}` (indexed) |
| GET | `/games/chess/players/{handle}` | `Games/Chess/Player` | A chess player's profile and last 20 finished games, props `{player, recent}` (404 for a handle that never played chess; noindex) |
| GET | `/games/2048` | `Games/2048/Index` | Playable |
| GET | `/games/solitare` | `Games/Solitare/Index` | Playable (Klondike) |
| GET | `/games/tarneeb` | `Games/Tarneeb/Index` | Playable (Tarneeb vs three AI; `?mode=online` opens the online lobby) |
| GET | `/games/trix` | `Games/Trix/Index` | Playable (Trix vs three AI; single or coop; `?mode=online` opens the online lobby) |
| GET | `/games/ludo` | `Games/Ludo/Index` | Playable (لودو: 2 to 4 players against the computer; `?mode=online` opens the online lobby) |
| GET | `/games/barsis` | `Games/Barsis/Index` | Playable (برسيس: the cowrie-shell cross game, one against one or two teams of two, against the computer; `?mode=online` opens the online lobby) |
| GET | `/games/{tarneeb,trix}/play/{code}` | `Games/Cards/Online` | One online table, props `{table}` with the viewer's own hand only (`CardPageController@play`; 404 for an unknown code; noindex) |
| GET | `/games/{ludo,barsis}/play/{code}` | `Games/Race/Online` | One online race table, props `{table}` (`CardPageController@play`; noindex) |
| GET | `/games/{tarneeb,trix,ludo,barsis}/leaderboard` | `Games/Cards/Leaderboard` | The top 100 rated players of that game, props `{game, players}` (indexed) |
| GET | `/games/{tarneeb,trix,ludo,barsis}/players/{handle}` | `Games/Cards/Player` | A player's record in that game and last 20 finished tables, props `{game, player, recent}` (noindex) |
| GET | `/games/officials` | `Games/Officials/Index` | Playable (وجوه الدولة: a face quiz on the current ministers, governors and presidential advisors; `OfficialsGameController@show` passes the pool built by `App\Services\Games\OfficialsQuizPool` from the `/govtcvs` tenures; see §Officials quiz) |
| GET | `/games/jisr` | `Games/Jisr/Index` | Playable (Jisr geographic bridge game from Syria to the world; MapLibre 2D/3D + precomputed graph) |
| GET | `/aman/fakenews` | `FakeNewsTest/Index` | Moved under [Aman](aman.md) (`/games/fakenews` 301-redirects here); media-literacy & fake-news verification quiz (`FakeNewsTestController`, backed by `resources/data/fake-news-claims.json` and `/api/v1/fakenews/{stats,answer,result}`) |

The classic arcade routes (`arbaa`, `2048`, `solitare`, `tarneeb`, `trix`, `ludo`, `barsis`) are public closures in `routes/web.php` with no middleware, no throttle and no auth gate — they are static shells, exactly like `/muslim`. `/aman/fakenews` (with `/games/fakenews` permanently redirecting) is served by `FakeNewsTestController@index` and records anonymous aggregate claim statistics via `/api/v1/fakenews/*`.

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
opponent is a small negamax search in `_lib/arbaa.ts` with three levels and
runs on the main thread.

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

The palette button opens a live preview of ten board themes and four piece
styles. The default pairs green and cream squares with the modern SVG set.
The board, dragged pieces and promotion dialog share the selection. Local,
computer and online games read the same device preference from
`sz-games-chess-appearance` after hydration. It does not change the site
theme, the opponent's board or the current position.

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
are simple SVG silhouettes drawn for the site (`ChessPiece.tsx`); squares use
theme tokens, and only the white and black of the pieces are fixed colours
(`Chess/styles.css`).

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
result opens a dialog with the score, any Elo changes and a review action.
Opening a past match does not replay the result.

**Local play.** `/games/chess` has the same three modes as Arbaa: a friend on
one device, the computer (three levels; colours alternate each game), and
online. The computer lists its root moves with chess.js, so it only ever plays
what the board allows, and searches below the root on its own small board
(alpha-beta, depth 1/2/4, a capture-only quiescence search, material and
piece-square tables) because chess.js builds SAN and FEN for every move it
lists, which is too slow for a search.

**The computer's pause.** In Chess and Arbaa the computer waits a random
500–1500 ms before it replies (`_lib/computerTurn.ts`, used through
`_components/useComputerMove.ts`), so the person sees their own move land and
then the reply. While it waits the status line shows «الحاسوب يفكّر…» and the
board takes no input. The pending move is tied to the position it was started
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
trump, contract, play) is checked by the PHP rules and carries the `step` its
client saw; a stale step is refused. Writes hold the table row in a
transaction.

**Clocks and the computer.** Each action has 30 s. The table acts by itself
at `due_at_ms`: a computer seat plays 0.9 s after its turn begins (2.5 s after
a finished trick, so people see it), a deal is scored and the next dealt 6 s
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
base; another roll after a 6; landing on an opponent sends every opponent
piece on that square home except on the eight safe squares (starts and stars);
a five-square home column and an exact roll to finish. No blockades and no
three-sixes rule.

**Barsis rules.** A cross of four 3x8 arms around the kitchen. A piece enters
down the middle of its own arm, goes once round anticlockwise and back up the
same middle (83 steps). Six cowries, counted by mouths up: 2, 3, 4 move that
many and end the throwing; شكّة (0) 6, دست (1) 10 and a خال, بنج (5) 25 and a
خال, بارا (6) 12, each of those throws again (at most 12 throws). A whole
throwing sequence is one `roll`; the values form a pool the player spends one
at a time, in any order; what cannot move is dropped. The خال (one step) is the
only way onto the board. Captures send pieces off the board; the eight شيرة
squares (row 4 of each outer column) are safe, and a piece may not land on a
شيرة an opponent holds. Exact count into the kitchen. With four players, a
seat whose four pieces are home moves its partner's. Seven-shell variants
are not offered.

**Code.** Rules: `_lib/ludo.ts`, `_lib/barsis.ts` and their PHP ports
`app/Support/Race/{Ludo,Barsis}.php`; table adapters
`app/Support/Race/{LudoGame,BarsisGame}.php`. Client: `_components/race/`
(`RacePlay`, the two SVG boards, `RaceOffline`), `Games/Race/Online.tsx`,
`_lib/raceText.ts`. `_lib/useOnlineTable.ts` (realtime, polling, due fetch,
countdown) is shared with `Games/Cards/Online.tsx`.

**Parity.** `tests/fixtures/{ludo,barsis}-parity.json` are whole seeded games
written by `_lib/race.parity.test.ts`: after every action the state, the legal
moves and the computer's choice, with refused actions mixed in, plus every
position's board square. `tests/Feature/Race/RaceRulesParityTest.php` replays
them in PHP. Regenerate only when the rules change on purpose:
`UPDATE_RACE_PARITY=1 npx vitest run resources/js/Pages/Games/_lib/race.parity.test.ts`.

## 2. Layout

```
resources/js/Pages/Games/
├── Index.tsx                    # hub: icon + title tile grid
├── 2048/Index.tsx               # page shell (MainLayout, GameShell) + styles.css
├── Arbaa/Index.tsx              # page shell + styles.css (board, disc colours, drop motion)
├── Chess/                       # Index (local + lobby), Online, Leaderboard, Player + styles.css
├── Solitare/Index.tsx           # page shell + styles.css
├── Tarneeb/Index.tsx            # page shell
├── Trix/Index.tsx               # page shell + styles.css
├── _components/
│   ├── GameShell.tsx            # shared sub-page chrome: back link + title
│   ├── GameMenu.tsx             # الإحصائيات / خيارات modals both tables share
│   ├── HeaderButton.tsx         # the strip button shape "القوانين" uses
│   ├── HeaderPortal.tsx         # portals a game's buttons into that strip
│   ├── gameHeaderActions.ts     # the header-slot context
│   ├── CardStyleToggle.tsx      # large-card preference switch
│   ├── Game2048.tsx             # the board: state, input, rendering
│   ├── Arbaa.tsx                # four in a row: modes, board, link sync, computer turn
│   ├── Solitaire.tsx            # clock, selection, undo, drag plumbing
│   ├── Tarneeb.tsx              # the table: seats, trick, bidding, hand
│   ├── Trix.tsx                 # the table: kingdoms, contracts, shed layout
│   └── table.css                # the shared .sz-tbl boundary (imported by both tables)
└── _lib/
    ├── cardDisplay.ts           # the large-card display preference
    ├── cardGames/
    │   ├── trick.ts             # shared trick-taking primitives
    │   ├── bidding.ts           # shared ascending auction
    │   ├── match.ts             # shared rounds / target scoring
    │   ├── hand.ts              # shared hand-evaluation primitives
    │   ├── avoidance.ts         # shared no-trump trick-avoidance round
    │   └── shedding.ts          # shared domino layout (trix / fan tan)
    ├── engine2048.ts            # pure 2048 rules (no React)
    ├── arbaa.ts                 # pure four-in-a-row rules, move links, computer player
    ├── computerTurn.ts          # the computer's random 500–1500 ms pause (Chess, Arbaa)
    ├── solitaire.ts             # pure Klondike rules (no React)
    ├── tarneeb.ts               # tarneeb round engine + scoring (no React)
    ├── tarneebAi.ts             # tarneeb bidding and play heuristics (no React)
    ├── trix.ts                  # trix contracts, kingdom and scoring (no React)
    ├── trixAi.ts                # trix contract choice and play (no React)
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
team scores the tricks it took when it reaches the bid, and the defenders score
the bid when it does not.

**Conventions.** Tarneeb varies from table to table, so everything variable is
an option in `DEFAULT_TARNEEB`: `target` (41), the bid range (7–13), and the
kaboot numbers below. The scoring rule itself is a standalone function, so a
table that scores differently can swap it.

**Kaboot** is the whole hand. Bidding it (the maximum bid) and making it scores
`kabootMade` (26); failing it costs the declarer's team `kabootLoss` (16) while
the defenders score `kabootDefence` (2) times their own tricks. A team that
sweeps all thirteen on a lower bid is paid its tricks plus a `sweepBonus` (3).
A kaboot loss is the one case where the declarer's entry is negative, which the
match model carries directly. The doubles some tables allow are still not
modelled.

`_lib/tarneebAi.ts` is the opponent, built on the shared hand reads in
`cardGames/hand.ts` (`power`, `groupBySuit`, `topSequence`). It is a small,
readable table policy — `estimateTricks` / `bestTrump` for the auction,
`chooseBid` and `chooseTrump`, and `choosePlay`, which wins a trick with the
cheapest card that beats the table, dumps low while partner is safe, and cashes
an ace in a side suit when leading. It is pure, so the same functions drive one
opponent or all four seats; `tarneebAi.test.ts` plays 200 AI-vs-AI rounds and
asserts every one ends in thirteen tricks with a legal score.

`_components/Tarneeb.tsx` is the table. Seat 0 is the player and the other three
are driven by `tarneebAi` through a timed effect, so a turn is followable. It
shows the four seats (opponents as a counted back), the trick in a plus with the
trump in the middle, and the player's hand fanned below, where only the legal
cards are tappable. The whole round is one `TarneebRound` value; the component
only turns taps into `bid` / `pass` / `chooseTrump` / `playCard` and lets
`cardGames/match.ts` carry the score between rounds.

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

Two ways to play, which is the **coop / single** split: **يهودية** every player
alone, or **فريقين** opposite seats are partners and their scores combine.

- The four avoidance contracts reduce to `cardGames/avoidance.ts` (a no-trump
  trick round that records what each seat collects); the positive التركس contract
  is `cardGames/shedding.ts` (a layout that grows out from a pivot — the Jacks).
- `_lib/trix.ts` is the Trix-specific part: the contracts and their scoring, and
  the kingdom/session structure (`createGame` → `beginDeal` → `chooseContract` →
  `finishDeal`). A deal is dealt *first* and the king names the contract from it,
  as at a real table.
- `_lib/trixAi.ts` is the opponent: it names a contract (picking التركس first,
  which is unavoidable — it is the only positive contract), and plays each
  avoidance contract by ducking and shedding the penalty card, sparing a winning
  partner in coop; the التركس contract is shed by building the longest suit.
- `_components/Trix.tsx` is the table; it shares the four-seat table boundary
  with tarneeb (`.sz-tbl*`, formerly `.sz-tar*`), and shows the trick plus or the
  shedding layout in the middle.

`scores.ts` tallies both tarneeb and trix (`GAMES_MATCH_KEYS`). The conventions
in `_lib/trix.ts` use the common numbers; doubling (التدبيل), early deal ends,
and redeal conditions are not modelled.

## The table (tarneeb and trix)

Both card tables share one invisible boundary, `.sz-tbl` in
`_components/table.css` (imported by both boards), so a deal
*is* the page rather than something scrolled to. The games page passes
`fit` to `GameShell`, which turns the shell into a fixed-height flex column
(`h-[calc(100svh-4rem-1px)]`) with `overflow-hidden`; the game fills the leftover
space as `flex h-full flex-col` and the boundary is `flex: 1 1 auto; min-height:
0`. Nothing scrolls at any viewport.

Inside the boundary the seats (`__seat--north/west/east`) are pinned to the
edges, `__centre` is a reserved play area a game styles for its own cards (the
trick plus, or the التركس shedding layout), and `__hand` runs along the bottom.
The layout is horizontal when the screen is wide and turns tall on phones (a
single `max-width: 640px` query rescales the card sizes and the centre), so the
table works in both orientations. The boundary is also the future home of a
custom table background — paint it on `.sz-tbl`.

Both games keep only the line that changes a turn (the contract, or the running
deal) on the page; the rest sits behind two buttons, `الإحصائيات` and `خيارات`,
that `_components/GameMenu.tsx` portals into `GameShell`'s header slot beside
"القوانين" (`_components/gameHeaderActions.ts` holds that slot's context, so the
game keeps the state while the buttons live in the shared header).
"الإحصائيات" holds the live scores and the win/loss record; "خيارات" holds the
card-style toggle, the mode switch (trix) and "جديد" (which closes the modal as
it starts a new game). Each game passes its own nodes in, since they score
differently.

## The header strip

Every game's buttons live in one strip in `GameShell`, rendered through the shared
`_components/HeaderButton.tsx` (icon + label on one line, the shape "القوانين"
uses). A game that owns its state portals its buttons in with
`_components/HeaderPortal.tsx`; Solitaire puts its four actions there while
keeping the clock/moves readouts on the page.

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
- **A match tally** — `{ played, wins, losses, draws }`, for a match game.
  `recordMatch('tarneeb', 'win')` returns the updated tally and `readStats`
  reads it; the value is JSON with a `v` field so the shape can migrate.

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

The hub grid, the `comingSoon` badge and the back navigation all follow from
the registry, so nothing else needs touching.

## 4. 2048

- **Rules live in `_lib/engine2048.ts`** with no React import, so they can be
  unit-tested and reused. The board is a flat `Tile[]`, not a 4×4 matrix: each
  tile carries a stable `id`, which is what lets a slide animate (same DOM node,
  changed `transform`) rather than snap.
- **Input**: arrow keys, WASD, and touch swipe. The listener ignores events
  originating in an input/textarea so the page stays usable.
- **Seeding happens in a mount effect, not in `useState`.** The server renders
  an empty grid; seeding a random board during SSR would produce a board the
  client can never match, and React would report a hydration mismatch.
- **Win** is 2048 — the overlay offers "متابعة اللعب". A `keepPlaying` latch
  stops the overlay re-appearing on the next move, since the 2048 tile is still
  on the board. **Loss** is a full board with no adjacent pair.

### 4.1 Animation

Four rules, all of them load-bearing:

1. **Tiles are placed with `transform`, never `left`/`top`.** A surviving tile
   keeps its DOM node across moves, so a move is a transform change the browser
   can transition. Positioning by `left`/`top` produces identical output and no
   animation at all — the transition never fires.
2. **The pitch is a custom property, and the inset is applied explicitly.**
   Both halves of that rule are non-obvious, and both fail silently:
   - A percentage in `translate()` resolves against the element's *own* width,
     so `translate(25%)` moves a quarter of a cell, not a cell — every slot
     collapses into the corner. `.sz-2048-cell` therefore derives its width from
     the pad and gaps it has to share (`4·cell + 3·gap = 100% − 2·pad`) and
     exposes `--sz-2048-pitch: calc(100% + gap)`, so a cell index multiplied by
     the pitch lands exactly on its slot.
   - An absolutely positioned element lays out against the containing block's
     **padding** box, so `left: 0` sits on the border and silently ignores the
     board's `p-2`. The grid then butts against the top-left and strands the
     padding on the bottom and right. Cells offset by `--sz-2048-pad` to keep
     the inset even.

   Change `--sz-2048-gap` or the board's padding and the grid still fills
   correctly; hand-written percentages will not survive it.
3. **The coloured face is a child element, not the positioned wrapper.** Both
   the slide and the pop need the transform axis; a pop on the wrapper would
   clobber the translate doing the sliding.
4. **The face is keyed on `Tile.merges`, the wrapper on `Tile.id`.** A tile
   that merges on two consecutive moves keeps both its id and its `merged`
   flag, so the pop would never replay. Keying the face on the merge count
   remounts it and restarts the animation.

`move()` also returns the tiles it **absorbed**, with the cell their killer
landed in. The component keeps them mounted for one slide as "ghosts" that
travel into the merge point and fade, instead of blinking out of existence.
They accumulate rather than replace, so a fast second move does not yank a
still-sliding ghost off the board.

Styles live in `resources/js/Pages/Games/2048/styles.css`, imported by
`2048/Index.tsx` so the board's CSS ships with the game (the card kit's shared
`.sz-card*` rules stay in `resources/css/app.css`). Timings are custom properties
(`--sz-2048-slide`, `--sz-2048-pop`, …) so the component can retune them, and
`GHOST_MS` in the component must stay in step with the CSS. The whole set is
disabled under `prefers-reduced-motion: reduce`.

## 5. Solitaire

Klondike draw-one. The rules are in `_lib/solitaire.ts` and are just as free of
React as the 2048 engine; the component owns the clock, the selection, the undo
stack and the two ways of moving a card.

- **`Deal` is an immutable value.** Every rule function returns a new `Deal` (or
  the same object when the move is illegal, so callers can compare), which is
  what makes undo a plain array of previous deals.
- **Moving a card two ways.** Native HTML5 drag for a pointer, tap-then-tap for
  touch, because `dragstart` never fires on touch. Card clicks call
  `stopPropagation` — they sit inside a clickable pile, and without it one tap
  is handled twice and cancels itself out.
- **`availableMoves()` returns *useful* moves, not legal ones.** It filters out
  a pile moving onto itself and any foundation-to-foundation move, which are
  legal under `canMove` but would bury the hint button.
- **`isFoundationSafe()` is the conventional heuristic, not a proof** — a King,
  or level opposite-colour foundations, or a 2 whose partner 2 is home. A false
  negative only means the player moves the card themselves.
- **The board is `dir="ltr"`** even though the page is RTL: a deal is read left
  to right, so the card corner index and centre pip are mirrored deliberately.
- **A column is three reserved bands, top to bottom:** the hidden stack, the
  face-up run, and a dock of empty space. Because the run is fanned sideways
  rather than cascaded, a column never grows downwards, so its height is
  decided entirely by those two reserved bands and a card dropped into a column
  moves nothing around it.
  - The hidden stack is given the height the column was **dealt** with
    (`colIndex + 1` cards), not the height it currently holds. Cards only ever
    leave a hidden stack, so reserving the original count pins the run below it
    in one place for the whole game.
  - The run is a `flex` row where each card after the first is pulled *left* by
    the fan step, leaving a strip of its left edge showing — which is exactly
    where the corner index is, so every card in the run stays identifiable and
    only the top one is fully visible. `--sz-sol-fan-step` therefore has to stay
    wider than the corner index, or a two-digit rank gets clipped. This is the
    one part of the board that gets *bigger* with more cards, so it is the part
    the layout has to be paid for in advance: `--sz-sol-fan-slots` is how many
    cards' worth of lane a column reserves, and the card is only
    `1 / (1 + step × slots)` as wide as its track. A run longer than the
    reservation keeps extending into the same lane and tucks under the next
    column rather than reflowing the board.
  - The waste is the one place still cascaded vertically, and it inherits the
    rule that is easy to get backwards: the sliver belongs to the card
    **underneath**, not the one being placed, which is why the component passes
    `--sz-sol-reveal` per card instead of CSS deriving it. The sliver is also
    the *opposite* of the pull — a card pulled up 8px still exposes most of
    itself, because the pull only decides how much of the card below gets
    covered — so the margin is `sliver − card height`. A card with nothing under
    it resets the margin, or it is pulled up over whatever is above the board.
- **Every card dimension is a `cqw` length against one container.** `.sz-sol`
  is the only element with `container-type: inline-size`, and the reserved
  heights, the fan step and even the corner index are all derived from it. That
  is not a style preference: the bands need *lengths*, and a percentage cannot
  supply them. `margin-top` percentages resolve against a width, but a
  `min-height` percentage resolves against an indefinite height and a
  `font-size` percentage against the parent's font-size — so the same expression
  that sizes a card silently resolves against a different box in each of those
  three places. Container units sidestep all of it, and nothing below `.sz-sol`
  may declare a container of its own or the inherited lengths shift underneath
  it.
- **The top row shares the tableau's tracks.** Stock, waste, a gap, then the
  four foundations, each card-sized slot left-aligned in its track, so the
  foundations sit over the rightmost columns the way a real deal is read. That
  is also why the Solitaire page asks `GameShell` for a wider container than
  2048 does: seven columns plus a fan lane each does not fit `max-w-3xl`.
- **A legal drop highlights the card that would receive it**, not the pile. The
  pile only takes a neutral hover tint; a background over the whole column
  paints across the hidden cards and reads as if they were the target. An empty
  column lights its placeholder instead, since that is the slot a card lands in.
- **Only the top waste card is grabbable.** Draw-one Klondike moves the single
  exposed card, so the ones fanned out beneath it are decoration and must not
  be draggable or clickable.
- **Card faces follow a real deck.** `PIP_LAYOUTS` in `Domain/games/cards.ts` places the
  number cards on the traditional three-column, seven-row grid, with each rank
  carrying exactly its own number of pips and everything below the middle line
  mirrored, as a printed deck is. Aces get one large centred pip; jacks, queens
  and kings get the letter with the suit beneath it. The corner index is inset
  from the centre treatments, because at small card sizes a centred pip
  otherwise overlaps it, and it — like every other piece of card text — is sized
  as a fraction of the card rather than in `rem`. A `rem` index has to be tuned
  per breakpoint to stay legible, and it silently stops matching the card the
  moment the board is scaled; the fan's step is derived from the same card
  width, so the two stay consistent instead.
- **The back follows the site theme.** Its tint, border and centre mark all come
  from the active theme's `primary`/`primary-foreground` tokens, so it changes
  with the theme the way the rest of the chrome does. The Syrian Zone mark is
  applied as a `mask` over a solid fill rather than as an image, which is what
  lets it take the theme's foreground colour instead of fighting the tint.

## 6. Storage

Device-local only, under the `sz-games-record-<slug>` localStorage keys
(`scores.ts`). There is no account sync and no migration: guests and logged-in
users share one store, and clearing site data clears the records. The keys are
namespaced away from `sz-muslim-*`, which is the only family the login
settings-sync engine walks. `recordResult(slug, value, compare)` takes
`higher` (2048's best score) or `lower` (solitaire's best time) and reports
whether the run set a record, so the UI can say so.

## 7. Discovery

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

