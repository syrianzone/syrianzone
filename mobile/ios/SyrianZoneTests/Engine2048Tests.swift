@testable import SyrianZone
import Foundation
import Testing

/// The web's engine2048.test.ts, case for case, then the run the screen plays.
struct Engine2048Tests {
  /// A board from rows of values (0 is an empty cell), with ids from 1.
  static func board(_ rows: [[Int]]) -> [Game2048.Tile] {
    var tiles: [Game2048.Tile] = []
    for (row, values) in rows.enumerated() {
      for (col, value) in values.enumerated() where value != 0 {
        tiles.append(Game2048.Tile(id: tiles.count + 1, value: value, row: row, col: col))
      }
    }
    return tiles
  }

  /// The board back as rows of values, for readable expectations.
  static func rows(_ tiles: [Game2048.Tile]) -> [[Int]] {
    var rows = Array(repeating: [0, 0, 0, 0], count: 4)
    for tile in tiles {
      rows[tile.row][tile.col] = tile.value
    }
    return rows
  }

  static func run(_ rows: [[Int]], score: Int = 0, keepPlaying: Bool = false) -> Game2048.Run? {
    Game2048.Run(Game2048.Save(tiles: Game2048.snapshot(board(rows)), score: score, keepPlaying: keepPlaying))
  }

  // MARK: - Move

  @Test
  func slidesAndMergesEachPairOnceTowardsTheEdge() {
    let result = Game2048.move(Self.board([[2, 2, 2, 2], [4, 0, 4, 8], [0, 0, 0, 2], [2, 4, 8, 16]]), .left)
    #expect(Self.rows(result.tiles) == [[4, 4, 0, 0], [8, 8, 0, 0], [2, 0, 0, 0], [2, 4, 8, 16]])
    #expect(result.gained == 16)
    #expect(result.moved)
    #expect(result.absorbed.count == 3)
  }

  @Test
  func mergesThePairNearestTheEdgeFirst() {
    let result = Game2048.move(Self.board([[2, 2, 2, 0], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]]), .right)
    #expect(Self.rows(result.tiles)[0] == [0, 0, 2, 4])
  }

  @Test
  func worksOnColumns() {
    let result = Game2048.move(Self.board([[2, 0, 0, 0], [2, 0, 0, 0], [4, 0, 0, 0], [4, 0, 0, 0]]), .down)
    #expect(Self.rows(result.tiles).map { $0[0] } == [0, 0, 4, 8])
  }

  @Test
  func reportsAMoveThatChangesNothing() {
    let result = Game2048.move(Self.board([[2, 4, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]]), .left)
    #expect(!result.moved)
    #expect(result.gained == 0)
  }

  @Test
  func sendsEachEatenTileToTheCellItsSurvivorEndsIn() {
    let result = Game2048.move(Self.board([[0, 2, 0, 2], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]]), .left)
    #expect(result.absorbed == [Game2048.AbsorbedTile(id: 2, value: 2, row: 0, col: 3, targetRow: 0, targetCol: 0)])
    #expect(result.tiles == [Game2048.Tile(id: 1, value: 4, row: 0, col: 0, merged: true, moved: true, merges: 1)])
  }

  // MARK: - Spawn and game over

  @Test(arguments: 0..<20)
  func fillsAnEmptyCellWithA2OrA4(seed: UInt64) throws {
    var generator = SeededGenerator(state: seed)
    let board = Self.board([[2, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]])
    let next = Game2048.spawn(board, id: 100, using: &generator)
    #expect(next.count == 2)
    #expect(next[0] == board[0])
    let spawned = try #require(next.last)
    #expect(spawned.id == 100)
    #expect(spawned.fresh)
    #expect([2, 4].contains(spawned.value))
    #expect(spawned.cell != 0)
    #expect((1..<16).contains(spawned.cell))
  }

  @Test
  func aFullBoardSpawnsNothing() {
    var generator = SeededGenerator(state: 1)
    let board = Self.board([[2, 4, 2, 4], [4, 2, 4, 2], [2, 4, 2, 4], [4, 2, 4, 2]])
    #expect(Game2048.spawn(board, id: 100, using: &generator) == board)
  }

  @Test
  func startsWithTwoTiles() {
    var generator = SeededGenerator(state: 7)
    let board = Game2048.newBoard(firstID: 100, using: &generator)
    #expect(board.map(\.id) == [100, 101])
    #expect(Set(board.map(\.cell)).count == 2)
  }

  @Test
  func isStuckOnlyWhenFullWithNoMatchingNeighbours() {
    #expect(!Game2048.canMove(Self.board([[2, 4, 2, 4], [4, 2, 4, 2], [2, 4, 2, 4], [4, 2, 4, 2]])))
    #expect(Game2048.canMove(Self.board([[2, 4, 2, 4], [4, 2, 4, 2], [2, 4, 2, 4], [4, 2, 4, 4]])))
    #expect(Game2048.canMove(Self.board([[2, 4, 2, 4], [4, 2, 4, 2], [2, 4, 2, 4], [4, 2, 4, 0]])))
  }

  // MARK: - Snapshot and restore

  @Test
  func roundTripsABoardWithoutAnimationFlags() throws {
    let original = Self.board([[2, 0, 0, 4], [0, 8, 0, 0], [0, 0, 0, 0], [2048, 0, 0, 2]])
    let data = try JSONEncoder().encode(Game2048.snapshot(original))
    let restored = try #require(Game2048.restore(JSONDecoder().decode([[Int]].self, from: data), firstID: 100))
    #expect(Self.rows(restored) == Self.rows(original))
    #expect(restored.allSatisfy { !$0.fresh && !$0.merged && !$0.moved })
  }

  @Test
  func rejectsAnythingThatIsNotALegalBoard() {
    #expect(Game2048.restore([], firstID: 100) == nil)
    #expect(Game2048.restore([[3, 0, 0]], firstID: 100) == nil)
    #expect(Game2048.restore([[2, 4, 0]], firstID: 100) == nil)
    #expect(Game2048.restore([[2, 0, 0], [4, 0, 0]], firstID: 100) == nil)
    #expect(Game2048.restore([[2, 0]], firstID: 100) == nil)
  }

  /// The web's `null` and `'2'` cases. Here the save is typed, so such data
  /// must not decode as one. Each is valid JSON of the wrong shape: the test
  /// fails if `Save` is ever made lenient.
  @Test(arguments: [
    #"{"tiles": null, "score": 0, "keepPlaying": false}"#,
    #"{"tiles": [["2", 0, 0]], "score": 0, "keepPlaying": false}"#,
    #"{"tiles": [[2, 0, 0]], "score": "0", "keepPlaying": false}"#,
    #"{"tiles": [[2, 0, 0]], "score": 0}"#
  ])
  func aSaveOfTheWrongShapeDoesNotDecode(json: String) {
    #expect((try? JSONDecoder().decode(Game2048.Save.self, from: Data(json.utf8))) == nil)
  }

  @Test
  func aSaveOfTheRightShapeIsPlayedOnlyWhenItsBoardIsLegal() throws {
    let legal = #"{"tiles": [[2, 0, 0]], "score": 0, "keepPlaying": false}"#
    let illegal = #"{"tiles": [[3, 0, 0]], "score": 0, "keepPlaying": false}"#
    #expect(try Game2048.Run(JSONDecoder().decode(Game2048.Save.self, from: Data(legal.utf8))) != nil)
    #expect(try Game2048.Run(JSONDecoder().decode(Game2048.Save.self, from: Data(illegal.utf8))) == nil)
  }

  // MARK: - Run

  @Test
  func aMoveSpawnsATileScoresAndCanBeUndoneOnce() throws {
    var generator = SeededGenerator(state: 3)
    let rows = [[2, 2, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 4]]
    var run = try #require(Self.run(rows, score: 10))
    #expect(run.play(.left, using: &generator))
    #expect(run.score == 14)
    // The merged 4, the 4 that slid, and the tile the move spawned.
    #expect(run.tiles.count == 3)
    #expect(run.ghosts.count == 1)
    #expect(Set(run.tiles.map(\.id)).count == 3)
    #expect(Set(run.tiles.map(\.id)).isDisjoint(with: run.ghosts.map(\.id)))

    run.undo()
    #expect(run.score == 10)
    #expect(Self.rows(run.tiles) == rows)
    #expect(run.ghosts.isEmpty)
    #expect(run.tiles.allSatisfy { !$0.fresh && !$0.merged && !$0.moved })
    let afterOneUndo = run
    run.undo()
    #expect(run == afterOneUndo)
  }

  @Test
  func aMoveThatChangesNothingIsNotPlayed() throws {
    var generator = SeededGenerator(state: 3)
    var run = try #require(Self.run([[2, 4, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]]))
    #expect(!run.play(.left, using: &generator))
    #expect(run.tiles.count == 2)
    #expect(run.previous == nil)
  }

  @Test
  func reaching2048WinsOnceAndThePlayerCanCarryOn() throws {
    var generator = SeededGenerator(state: 3)
    var run = try #require(Self.run([[1024, 1024, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]]))
    #expect(run.play(.left, using: &generator))
    #expect(run.phase == .won)
    #expect(!run.play(.right, using: &generator))

    run.continuePlaying()
    #expect(run.phase == .playing)
    #expect(run.play(.right, using: &generator))
    #expect(run.phase == .playing)
    #expect(run.save?.keepPlaying == true)
  }

  @Test(arguments: 0..<8)
  func aBoardWithNoMoveLeftIsLostAndNotSaved(seed: UInt64) throws {
    var generator = SeededGenerator(state: seed)
    // After the slide the one empty cell sits between a 32 and a 512, so
    // neither a 2 nor a 4 there can merge.
    var run = try #require(Self.run([[0, 8, 16, 32], [64, 128, 256, 512], [8, 16, 32, 64], [128, 256, 512, 1024]]))
    #expect(run.play(.left, using: &generator))
    #expect(run.phase == .lost)
    #expect(run.save == nil)
    run.undo()
    #expect(run.phase == .playing)
    #expect(run.save != nil)
  }

  @Test
  func aSavedGameComesBackAsItWas() throws {
    let rows = [[2, 0, 0, 4], [0, 8, 0, 0], [0, 0, 0, 0], [2048, 0, 0, 2]]
    let won = try #require(Self.run(rows, score: 20000))
    #expect(won.phase == .won)
    #expect(won.score == 20000)
    #expect(Self.rows(won.tiles) == rows)
    let carriedOn = try #require(Self.run(rows, score: 20000, keepPlaying: true))
    #expect(carriedOn.phase == .playing)

    let save = try #require(carriedOn.save)
    let data = try JSONEncoder().encode(save)
    #expect(try Game2048.Run(JSONDecoder().decode(Game2048.Save.self, from: data)) == carriedOn)
  }

  @Test
  func aSaveThatCannotBePlayedIsDropped() {
    #expect(Self.run([[2, 4, 2, 4], [4, 2, 4, 2], [2, 4, 2, 4], [4, 2, 4, 2]]) == nil)
    #expect(Self.run([[2, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]], score: -1) == nil)
    #expect(Game2048.Run(Game2048.Save(tiles: [[3, 0, 0]], score: 0, keepPlaying: false)) == nil)
  }

  @Test
  func aNewGameStartsWithTwoTilesAndNoScore() {
    var generator = SeededGenerator(state: 11)
    let run = Game2048.Run(using: &generator)
    #expect(run.tiles.count == 2)
    #expect(run.score == 0)
    #expect(run.phase == .playing)
    #expect(run.previous == nil)
  }
}
