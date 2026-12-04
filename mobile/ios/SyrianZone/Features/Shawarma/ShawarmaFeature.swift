import ComposableArchitecture
import SwiftUI

/// @macdoos's shawarma tier list (the website's /shawarma): four tiers of
/// places, each with its logo and its Instagram or Facebook page. The list
/// ships with the app, and only the logos come from the website.
@Reducer
struct ShawarmaFeature: Sendable {
  // MARK: - State

  @ObservableState
  struct State: Equatable {}

  // MARK: - Action

  enum Action {}

  // MARK: - Logic

  var body: some ReducerOf<Self> {
    EmptyReducer()
  }
}

// MARK: - View

struct ShawarmaView: View {
  let store: StoreOf<ShawarmaFeature>

  var body: some View {
    ScrollView {
      VStack(spacing: 20) {
        Text("@macdoos's Shawarma Tier List")
          .font(.title2.bold())
          .multilineTextAlignment(.center)
          .accessibilityAddTraits(.isHeader)
        VStack(spacing: 0) {
          ForEach(ShawarmaTier.all, id: \.rank) { tier in
            if tier.rank != ShawarmaTier.all.first?.rank {
              Divider()
            }
            TierRow(tier: tier)
          }
        }
        .background(Color(.secondarySystemGroupedBackground))
        .clipShape(RoundedRectangle(cornerRadius: 16, style: .continuous))
      }
      .padding(16)
      // The website shows this page left to right, in English.
      .environment(\.layoutDirection, .leftToRight)
    }
    .background(Color(.systemGroupedBackground))
    .navigationTitle("تير ليست الشاورما")
    .navigationBarTitleDisplayMode(.inline)
  }
}

/// A tier: its letter in a coloured cell, then its places.
private struct TierRow: View {
  let tier: ShawarmaTier
  /// The column grows with the text, so a large text size gets fewer, wider columns.
  @ScaledMetric(relativeTo: .subheadline) private var tileWidth: CGFloat = 84

  var body: some View {
    LazyVGrid(columns: [GridItem(.adaptive(minimum: tileWidth), spacing: 12)], spacing: 16) {
      ForEach(tier.spots, id: \.name) { spot in
        SpotTile(spot: spot)
      }
    }
    .padding(12)
    .padding(.leading, 64)
    // A background takes the height of the places, however many rows they fill.
    .background(alignment: .leading) {
      Text(tier.rank)
        .font(.system(size: 40, weight: .heavy, design: .rounded))
        .foregroundStyle(.black)
        .frame(width: 64)
        .frame(maxHeight: .infinity)
        .background(color)
        .accessibilityLabel("Tier \(tier.rank)")
        .accessibilityAddTraits(.isHeader)
        .accessibilitySortPriority(1)
    }
    // Each row is its own container, so the letter is read just before its own places.
    .accessibilityElement(children: .contain)
  }

  private var color: Color {
    switch tier.rank {
    case "S": .red
    case "A": .orange
    case "B": .yellow
    default: .green
    }
  }
}

private struct SpotTile: View {
  let spot: ShawarmaTier.Spot
  @Environment(\.openURL) private var openURL

  var body: some View {
    Button {
      if let url = spot.url {
        openURL(url)
      }
    } label: {
      VStack(spacing: 6) {
        RemoteImage(url: spot.logoURL, size: 72, cornerRadius: 16, systemImage: "fork.knife")
          .overlay {
            RoundedRectangle(cornerRadius: 16).strokeBorder(Color(.separator))
          }
        Text(spot.name)
          .font(.subheadline.weight(.semibold))
          .foregroundStyle(.primary)
          .lineLimit(2)
          .multilineTextAlignment(.center)
        Text(spot.network.rawValue)
          .font(.caption2)
          .foregroundStyle(.secondary)
          .lineLimit(1)
      }
      .frame(maxWidth: .infinity)
    }
    .buttonStyle(.plain)
    .accessibilityElement(children: .combine)
  }
}
