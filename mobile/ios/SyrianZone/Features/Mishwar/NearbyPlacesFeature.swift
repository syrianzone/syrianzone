import ComposableArchitecture
import CoreLocation
import SwiftUI

/// Places near the person, nearest first. The position is asked for once,
/// when they tap, and only sent with this request.
@Reducer
struct NearbyPlacesFeature: Sendable {
  // MARK: - Dependencies

  @Dependency(\.apiClient) private var apiClient
  @Dependency(\.location) private var location

  // MARK: - State

  @ObservableState
  struct State: Equatable {
    var places: [NearbyPlace] = []
    var hasLoaded = false
    var status: Status = .idle
  }

  enum Status: Equatable {
    case idle
    case locating
    case loading
    case failed(String)
  }

  // MARK: - Action

  enum Action {
    case findTapped
    case located(latitude: Double, longitude: Double)
    case loaded([NearbyPlace])
    case failed(String)
  }

  // MARK: - Logic

  var body: some ReducerOf<Self> {
    Reduce<State, Action> { state, action in
      switch action {
      case .findTapped:
        guard state.status != .locating, state.status != .loading else { return .none }
        state.status = .locating
        return .run { [location] send in
          let coordinate = try await location.current(1000)
          await send(.located(latitude: coordinate.latitude, longitude: coordinate.longitude))
        } catch: { error, send in
          await send(.failed((error as? LocalizedError)?.errorDescription ?? LocationError.unavailable.errorDescription ?? ""))
        }

      case .located(let latitude, let longitude):
        state.status = .loading
        return .run { [apiClient] send in
          try await send(.loaded(apiClient.nearbyPlaces(latitude, longitude)))
        } catch: { _, send in
          await send(.failed("تعذّر تحميل الأماكن القريبة. تحقّق من اتصالك."))
        }

      case .loaded(let places):
        state.places = places
        state.hasLoaded = true
        state.status = .idle
        return .none

      case .failed(let message):
        state.status = .failed(message)
        return .none
      }
    }
  }
}

// MARK: - View

struct NearbyPlacesView: View {
  let store: StoreOf<NearbyPlacesFeature>

  var body: some View {
    List {
      if !store.hasLoaded {
        Section {
          VStack(spacing: 12) {
            Image(systemName: "location.circle.fill")
              .font(.system(size: 48))
              .foregroundStyle(.tint)
            Text("اكتشف الأماكن القريبة منك")
              .font(.headline)
            Text("يُستخدم موقعك مرة واحدة لهذا البحث فقط، ولا يُحفظ.")
              .font(.subheadline)
              .foregroundStyle(.secondary)
              .multilineTextAlignment(.center)
            findButton
          }
          .frame(maxWidth: .infinity)
          .padding(.vertical, 16)
        }
      }
      if case .failed(let message) = store.status {
        Section {
          Label(message, systemImage: "exclamationmark.triangle")
            .foregroundStyle(.orange)
        }
      }
      if store.hasLoaded {
        Section {
          if store.places.isEmpty {
            Text("لا أماكن مضافة قربك بعد.").foregroundStyle(.secondary)
          }
          ForEach(store.places, id: \.id) { place in
            RouteLink(state: .place(PlaceDetailFeature.State(id: place.id, name: place.name))) {
              ItemRow(
                title: place.name,
                subtitle: [PlaceCategory(rawValue: place.category)?.labelAr, distance(place.distanceM)].compactMap(\.self).joined(separator: " · "),
                detail: place.description,
                imageURL: place.thumbUrl.flatMap(URL.init(string:)),
                systemImage: PlaceCategory(rawValue: place.category)?.systemImage ?? "mappin"
              )
            }
          }
        } header: {
          HStack {
            Text("الأقرب أولاً")
            Spacer()
            findButton.font(.footnote).textCase(nil)
          }
        }
      }
    }
    .navigationTitle("بالقرب مني")
    .navigationBarTitleDisplayMode(.inline)
  }

  @ViewBuilder
  private var findButton: some View {
    let busy = store.status == .locating || store.status == .loading
    Button {
      store.send(.findTapped)
    } label: {
      if busy {
        ProgressView()
      } else {
        Label(store.hasLoaded ? "تحديث" : "استخدم موقعي", systemImage: "location.fill")
      }
    }
    .buttonStyle(.borderedProminent)
    .labelStyle(.titleAndIcon)
    .disabled(busy)
  }

  private func distance(_ meters: Int) -> String {
    meters < 1000 ? "\(meters) م" : String(format: "%.1f كم", Double(meters) / 1000)
  }
}
