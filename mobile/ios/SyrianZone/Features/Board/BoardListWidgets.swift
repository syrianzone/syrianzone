import ComposableArchitecture
import Nuke
import NukeUI
import SwiftUI

// The widgets that are short lists: events, guides, nearby places, transit
// cities, questions, headlines, and the recipe of the day.

/// Rows with a hairline between them.
struct BoardRows<Data: RandomAccessCollection, ID: Hashable, Row: View>: View {
  let data: Data
  let id: KeyPath<Data.Element, ID>
  @ViewBuilder let row: (Data.Element) -> Row

  var body: some View {
    VStack(spacing: 0) {
      ForEach(data, id: id) { item in
        row(item)
          .frame(maxWidth: .infinity, alignment: .leading)
          .padding(.horizontal, 12)
          .padding(.vertical, 8)
          .contentShape(.rect)
        Divider().padding(.leading, 12)
      }
    }
  }
}

/// A row that opens a web address, or the row alone when it has none.
struct BoardLink<Label: View>: View {
  let address: String?
  @ViewBuilder let label: () -> Label

  var body: some View {
    if let url = address.flatMap(URL.init(string:)), url.scheme == "https" {
      Link(destination: url, label: label)
        .buttonStyle(.plain)
    } else {
      label()
    }
  }
}

// MARK: - Events

struct BoardEventsView: View {
  let events: TodayEvents
  /// The governorate asked for, for the note when the events are from elsewhere.
  let place: String
  /// Wide enough for `18:30` at any text size.
  @ScaledMetric(relativeTo: .caption) private var timeWidth: CGFloat = 48

  var body: some View {
    if events.events.isEmpty {
      BoardTileNote(text: "لا توجد فعاليات اليوم")
    } else {
      VStack(spacing: 0) {
        if events.isFallback {
          Text("لا توجد فعاليات اليوم في \(place)، نعرض فعاليات من باقي المحافظات.")
            .font(.caption)
            .foregroundStyle(.secondary)
            .frame(maxWidth: .infinity, alignment: .leading)
            .padding(.horizontal, 12)
            .padding(.vertical, 6)
          Divider()
        }
        BoardRows(data: events.events, id: \.id) { event in
          BoardLink(address: event.url) {
            HStack(alignment: .top, spacing: 12) {
              // An event that runs for days often has no start time today.
              Text(event.eventTime.nonEmpty.map { String($0.prefix(5)) } ?? "طوال اليوم")
                .font(.caption.weight(.semibold).monospacedDigit())
                .foregroundStyle(.secondary)
                .frame(width: timeWidth)
              VStack(alignment: .leading, spacing: 2) {
                Text(event.name).font(.subheadline).lineLimit(2)
                Label(event.isOnline ? "عبر الإنترنت" : event.address.isEmpty ? "مكان غير محدد" : event.address, systemImage: event.isOnline ? "globe" : "mappin")
                  .font(.caption)
                  .foregroundStyle(.secondary)
                  .lineLimit(1)
                if let detail = Self.detail(event) {
                  Text(detail).font(.caption).foregroundStyle(.secondary).lineLimit(1)
                }
              }
            }
            .accessibilityElement(children: .combine)
          }
        }
      }
    }
  }

  /// `مجاني · موسيقى`, or `5,000 ل.س`, or nothing.
  private static func detail(_ event: TodayEvent) -> String? {
    let price = event.isFree ? "مجاني" : event.ticketPrice.map { "\($0.formatted(.number.locale(Locale(identifier: "en_US")))) ل.س" }
    let parts = [price, event.category.nonEmpty].compactMap(\.self)
    return parts.isEmpty ? nil : parts.joined(separator: " · ")
  }
}

// MARK: - Guides

struct BoardGuidesView: View {
  let guides: [Guide]

  var body: some View {
    if guides.isEmpty {
      BoardTileNote(text: "لا يوجد مساهمون بعد")
    } else {
      // The whole list opens the guides' own screen.
      NavigationLink(state: Route.State.guides(GuidesFeature.State())) {
        BoardRows(data: guides, id: \.userId) { guide in
          HStack(spacing: 12) {
            Text("\(guide.rank)")
              .font(.caption.weight(.semibold).monospacedDigit())
              .foregroundStyle(.secondary)
              .frame(minWidth: 16)
            RemoteImage(url: guide.avatarUrl.flatMap(URL.init(string:)), size: 28, cornerRadius: 14, systemImage: "person.fill")
            VStack(alignment: .leading, spacing: 2) {
              Text(guide.name).font(.subheadline).lineLimit(1)
              Text("\(guide.approvedCount) مساهمة · \(guide.savesTotal) حفظ").font(.caption).foregroundStyle(.secondary)
            }
          }
          .accessibilityElement(children: .combine)
        }
      }
      .buttonStyle(.plain)
    }
  }
}

// MARK: - Nearby places

struct BoardNearbyView: View {
  let places: [NearbyPlace]

  var body: some View {
    if places.isEmpty {
      BoardTileNote(text: "لا توجد أماكن ضمن هذا النطاق")
    } else {
      BoardRows(data: places, id: \.id) { place in
        NavigationLink(state: Route.State.place(PlaceDetailFeature.State(id: place.id, name: place.name))) {
          HStack(spacing: 8) {
            VStack(alignment: .leading, spacing: 2) {
              Text(place.name).font(.subheadline).lineLimit(1)
              Text(PlaceCategory(rawValue: place.category)?.labelAr ?? place.category).font(.caption).foregroundStyle(.secondary)
            }
            Spacer(minLength: 0)
            Text(String(format: "%.1f كم", Double(place.distanceM) / 1000))
              .font(.caption.monospacedDigit())
              .foregroundStyle(.secondary)
          }
          .accessibilityElement(children: .combine)
        }
        .buttonStyle(.plain)
      }
    }
  }
}

// MARK: - Transit

struct BoardTransitView: View {
  let cities: [TransitCity]

  var body: some View {
    if cities.isEmpty {
      BoardTileNote(text: "لا توجد مدن متاحة")
    } else {
      BoardRows(data: cities, id: \.id) { city in
        NavigationLink(state: Route.State.transitCity(TransitCityFeature.State(cityID: city.id, nameAr: city.nameAr))) {
          HStack(spacing: 8) {
            Text(city.nameAr).font(.subheadline).lineLimit(1)
            Spacer(minLength: 0)
            Text("\(city.routeCount) خط").font(.caption.monospacedDigit()).foregroundStyle(.secondary)
          }
          .accessibilityElement(children: .combine)
        }
        .buttonStyle(.plain)
      }
    }
  }
}

// MARK: - Answers

struct BoardAnswersView: View {
  let questions: [BoardAnswer]

  var body: some View {
    if questions.isEmpty {
      BoardTileNote(text: "لا توجد أسئلة بعد")
    } else {
      BoardRows(data: questions, id: \.id) { question in
        BoardLink(address: question.url) {
          VStack(alignment: .leading, spacing: 4) {
            Text(question.title).font(.subheadline).lineLimit(2).multilineTextAlignment(.leading)
            Text((question.tags.prefix(3) + ["\(question.answerCount) إجابة"]).joined(separator: " · "))
              .font(.caption)
              .foregroundStyle(.secondary)
              .lineLimit(1)
          }
          .accessibilityElement(children: .combine)
        }
      }
    }
  }
}

// MARK: - News

struct BoardFeedView: View {
  let feed: BoardFeed

  var body: some View {
    if feed.items.isEmpty {
      BoardTileNote(text: "لا توجد أخبار")
    } else {
      BoardRows(data: Array(feed.items.enumerated()), id: \.offset) { _, item in
        BoardLink(address: item.link) {
          HStack(alignment: .top, spacing: 8) {
            Text(item.title).font(.subheadline).lineLimit(3).multilineTextAlignment(.leading)
            Spacer(minLength: 0)
            if let date = item.publishedAt.flatMap(LenientDateTranscoder.parse) {
              // Day and month in digits: a long Arabic headline keeps the width.
              Text(date.formatted(.dateTime.day(.twoDigits).month(.twoDigits).locale(Locale(identifier: "en_GB"))))
                .font(.caption.monospacedDigit())
                .foregroundStyle(.secondary)
            }
          }
          .accessibilityElement(children: .combine)
        }
      }
    }
  }
}

// MARK: - Recipe

struct BoardRecipeView: View {
  let recipe: BoardRecipe

  var body: some View {
    let url = recipe.imageUrl.flatMap(URL.init(string:))
    BoardLink(address: recipe.url) {
      // A tall card shows the photo across its width, a short one beside the text.
      ViewThatFits(in: .vertical) {
        VStack(alignment: .leading, spacing: 8) {
          Color(.tertiarySystemFill)
            .frame(minHeight: 96, maxHeight: .infinity)
            .overlay {
              LazyImage(request: url.map {
                ImageRequest(url: $0, processors: [.resize(size: CGSize(width: 680, height: 340), contentMode: .aspectFill, crop: true)])
              }) { state in
                if let image = state.image {
                  image.resizable().scaledToFill()
                } else {
                  Image(systemName: "fork.knife").foregroundStyle(.secondary)
                }
              }
            }
            .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
            .accessibilityHidden(true)
          facts
        }
        HStack(alignment: .top, spacing: 12) {
          RemoteImage(url: url, size: 72, cornerRadius: 12, systemImage: "fork.knife")
          facts
          Spacer(minLength: 0)
        }
      }
      .padding(12)
      .contentShape(.rect)
      .accessibilityElement(children: .combine)
    }
  }

  private var facts: some View {
    VStack(alignment: .leading, spacing: 4) {
      Text(recipe.name).font(.headline).lineLimit(2).multilineTextAlignment(.leading)
      let facts = [recipe.city.nonEmpty, recipe.timeNeeded.first?.value, recipe.difficulty.nonEmpty].compactMap(\.self)
      if !facts.isEmpty {
        Text(facts.joined(separator: " · ")).font(.caption).foregroundStyle(.secondary).lineLimit(1)
      }
      if !recipe.tags.isEmpty {
        Text(recipe.tags.prefix(3).joined(separator: " · ")).font(.caption).foregroundStyle(.secondary).lineLimit(1)
      }
      Text("food.syrian.zone")
        .font(.caption2)
        .foregroundStyle(.tertiary)
        .environment(\.layoutDirection, .leftToRight)
    }
  }
}
