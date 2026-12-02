import Foundation

/// The size a picked photo is sent at. The server refuses an edge under its
/// minimum: 64 pixels for an avatar, 200 for a place photo.
enum UploadSize {
  /// The long side in pixels: at most `maxSide`, unless scaling to it would
  /// take the short side under `minSide` with a pixel to spare for rounding.
  /// Such a wide image keeps its size. nil when the short side is already
  /// under `minSide`.
  static func longSide(width: Int, height: Int, minSide: Int, maxSide: Int = 2048) -> Int? {
    let long = max(width, height)
    let short = min(width, height)
    guard short >= minSide else { return nil }
    guard long > maxSide, short * maxSide >= (minSide + 1) * long else { return long }
    return maxSide
  }
}
