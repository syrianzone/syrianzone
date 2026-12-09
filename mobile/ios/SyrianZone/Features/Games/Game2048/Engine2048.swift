import Foundation

// A port of the web's 2048 rules (resources/js/Pages/Games/_lib/engine2048.ts).
// Change both together. The board is a flat list of tiles, not a 4x4 matrix:
// every tile has a stable id, which lets the view slide a tile to its new cell
// instead of snapping values around. It only needs Foundation, so it compiles
// and tests off a Mac.

enum Game2048 {
  static let size = 4
  static let target = 2048

  enum Direction: CaseIterable, Sendable {
    case up, down, left, right
  }

  struct Tile: Equatable, Identifiable, Sendable {
    let id: Int
    var value: Int
    var row: Int
    var col: Int
    /// Spawned by the last move.
    var fresh = false
    /// Absorbed a follower by the last move.
    var merged = false
    /// Relocated by the last move.
    var moved = false
    /// How many followers this tile has absorbed. A tile that merges twice in
    /// a row keeps its id, so the view keys its face on this to replay the pop.
    var merges = 0

    var cell: Int {
      row * Game2048.size + col
    }
  }

  /// A tile eaten by a merge. The view slides it into its killer.
  struct AbsorbedTile: Equatable, Identifiable, Sendable {
    let id: Int
    let value: Int
    /// The cell it started in.
    let row: Int
    let col: Int
    /// The cell the surviving tile ended in.
    let targetRow: Int
    let targetCol: Int
  }

  struct MoveResult: Equatable, Sendable {
    var tiles: [Tile]
    var absorbed: [AbsorbedTile]
    var moved: Bool
    var gained: Int
  }

  /// The cells of line `index`, ordered from the edge the tiles travel toward.
  private static func cells(_ direction: Direction, _ index: Int) -> [Int] {
    (0..<size).map { step in
      switch direction {
      case .left: index * size + step
      case .right: index * size + (size - 1 - step)
      case .up: step * size + index
      case .down: (size - 1 - step) * size + index
      }
    }
  }

  /// Appends a 2 (90%) or a 4 (10%) in a random empty cell. A full board
  /// comes back as it is.
  static func spawn(_ board: [Tile], id: Int, using generator: inout some RandomNumberGenerator) -> [Tile] {
    let taken = Set(board.map(\.cell))
    guard let cell = (0..<size * size).filter({ !taken.contains($0) }).randomElement(using: &generator) else {
      return board
    }
    let value = Double.random(in: 0..<1, using: &generator) < 0.9 ? 2 : 4
    return board + [Tile(id: id, value: value, row: cell / size, col: cell % size, fresh: true)]
  }

  /// A fresh game: two starting tiles, with ids `firstID` and the one after.
  static func newBoard(firstID: Int, using generator: inout some RandomNumberGenerator) -> [Tile] {
    spawn(spawn([], id: firstID, using: &generator), id: firstID + 1, using: &generator)
  }

  /// Slides and merges every line. A tile merges at most once per move.
  static func move(_ board: [Tile], _ direction: Direction) -> MoveResult {
    var next: [Tile] = []
    // Followers that got eaten, with the id of the tile that ate them.
    var eaten: [(tile: Tile, by: Int)] = []
    var moved = false
    var gained = 0

    for index in 0..<size {
      let cells = cells(direction, index)
      let line = cells.compactMap { cell in board.first { $0.cell == cell } }

      var packed: [Tile] = []
      var position = 0
      while position < line.count {
        var tile = line[position]
        tile.fresh = false
        tile.merged = position + 1 < line.count && line[position + 1].value == tile.value
        if tile.merged {
          tile.value *= 2
          tile.merges += 1
          eaten.append((line[position + 1], tile.id))
          gained += tile.value
          moved = true
          position += 1
        }
        packed.append(tile)
        position += 1
      }

      for (var tile, cell) in zip(packed, cells) {
        let (row, col) = (cell / size, cell % size)
        tile.moved = row != tile.row || col != tile.col
        moved = moved || tile.moved
        (tile.row, tile.col) = (row, col)
        next.append(tile)
      }
    }

    let absorbed = eaten.compactMap { tile, by in
      next.first { $0.id == by }.map { survivor in
        AbsorbedTile(id: tile.id, value: tile.value, row: tile.row, col: tile.col, targetRow: survivor.row, targetCol: survivor.col)
      }
    }
    return MoveResult(tiles: next, absorbed: absorbed, moved: moved, gained: gained)
  }

  /// A board is stuck only when it is full and no two neighbours match.
  static func canMove(_ board: [Tile]) -> Bool {
    if board.count < size * size {
      return true
    }
    return board.contains { tile in
      board.contains { other in
        other.value == tile.value
          && ((other.row == tile.row && other.col == tile.col + 1) || (other.row == tile.row + 1 && other.col == tile.col))
      }
    }
  }

  static func highestTile(_ board: [Tile]) -> Int {
    board.map(\.value).max() ?? 0
  }

  /// A saved board: one `[value, row, col]` triple per tile.
  static func snapshot(_ board: [Tile]) -> [[Int]] {
    board.map { [$0.value, $0.row, $0.col] }
  }

  /// Rebuilds a board from a snapshot read back from storage, or nil when it
  /// is not a legal board (damaged, or from an older shape). Restored tiles
  /// carry no animation flags, so reopening the game does not replay a move.
  static func restore(_ snapshot: [[Int]], firstID: Int) -> [Tile]? {
    guard !snapshot.isEmpty, snapshot.count <= size * size else { return nil }
    var seen: Set<Int> = []
    var tiles: [Tile] = []
    for entry in snapshot {
      guard entry.count == 3 else { return nil }
      let (value, row, col) = (entry[0], entry[1], entry[2])
      let isPowerOfTwo = value >= 2 && value & (value - 1) == 0
      let isOnBoard = (0..<size).contains(row) && (0..<size).contains(col)
      guard isPowerOfTwo, isOnBoard, seen.insert(row * size + col).inserted else { return nil }
      tiles.append(Tile(id: firstID + tiles.count, value: value, row: row, col: col))
    }
    return tiles
  }
}

// MARK: - Run

extension Game2048 {
  /// What survives leaving the app: the board, the score, and whether 2048 is
  /// behind us.
  struct Save: Codable, Equatable, Sendable {
    var tiles: [[Int]]
    var score: Int
    var keepPlaying: Bool
  }

  /// One game as the screen plays it: what the web's Game2048 component keeps
  /// in its state, with the moves that change it.
  struct Run: Equatable, Sendable {
    enum Phase: Equatable, Sendable {
      case playing, won, lost
    }

    /// One position the player can step back to.
    struct Turn: Equatable, Sendable {
      var tiles: [Tile]
      var score: Int
    }

    var tiles: [Tile]
    /// Tiles the last move merged away, kept until the next move so the view
    /// can slide each one under the tile that absorbed it.
    var ghosts: [AbsorbedTile] = []
    var score = 0
    var phase = Phase.playing
    /// Latched once the player carries on past 2048, so the tile still on the
    /// board cannot raise the win card again on the next move.
    var keepPlaying = false
    /// One step back. Cleared after use, so undo cannot be chained into a rewind.
    var previous: Turn?
    /// Ids are never reused within a run: a ghost and a new tile on screen
    /// together must not share one.
    private var nextID: Int

    init(using generator: inout some RandomNumberGenerator) {
      tiles = Game2048.newBoard(firstID: 1, using: &generator)
      nextID = 3
    }

    /// A saved game, or nil when the save is not a board that can still be played.
    init?(_ save: Save) {
      guard save.score >= 0, let tiles = Game2048.restore(save.tiles, firstID: 1), Game2048.canMove(tiles) else { return nil }
      self.tiles = tiles
      score = save.score
      keepPlaying = save.keepPlaying
      nextID = tiles.count + 1
      // A game saved with the win card up comes back with it up: the player
      // still owes the choice between carrying on and starting over.
      phase = !keepPlaying && Game2048.highestTile(tiles) >= Game2048.target ? .won : .playing
    }

    /// What to store. Nothing once the game is lost: the next visit starts fresh.
    var save: Save? {
      phase == .lost ? nil : Save(tiles: Game2048.snapshot(tiles), score: score, keepPlaying: keepPlaying)
    }

    /// Plays a move. Returns false when it changes nothing.
    @discardableResult
    mutating func play(_ direction: Direction, using generator: inout some RandomNumberGenerator) -> Bool {
      guard phase == .playing else { return false }
      let result = Game2048.move(tiles, direction)
      guard result.moved else { return false }
      previous = Turn(tiles: tiles, score: score)
      tiles = Game2048.spawn(result.tiles, id: nextID, using: &generator)
      nextID += 1
      ghosts = result.absorbed
      score += result.gained
      if !keepPlaying, Game2048.highestTile(tiles) >= Game2048.target {
        phase = .won
      } else if !Game2048.canMove(tiles) {
        phase = .lost
      }
      return true
    }

    mutating func undo() {
      guard let previous else { return }
      // Without the animation flags: stepping back should not replay the
      // spawn and pop of the move being undone.
      tiles = previous.tiles.map { tile in
        var tile = tile
        (tile.fresh, tile.merged, tile.moved) = (false, false, false)
        return tile
      }
      score = previous.score
      self.previous = nil
      ghosts = []
      phase = .playing
    }

    /// Carries on past 2048.
    mutating func continuePlaying() {
      keepPlaying = true
      phase = .playing
    }
  }
}
