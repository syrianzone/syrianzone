@testable import SyrianZone
import ComposableArchitecture
import Foundation
import Testing

/// Home's own links and settings: what the device keeps, and what goes to
/// the account. The last two cases of the website's `links.test.ts` are
/// here, because the account write is the reducer's.
@MainActor
@Suite(.serialized)
struct HomeFeatureTests {
  static let user = AccountUser(id: 7, name: "سلمى", email: "salma@example.com")
  static let link = CustomLink(id: "a", url: "https://www.aljazeera.net", name: "الجزيرة")

  /// Home with the given device state. The widgets' requests fail, so only
  /// what the account is sent matters.
  func home(
    signedIn: Bool,
    links: [CustomLink] = [],
    sent: LockIsolated<[HomeAccountSettings]>
  ) -> TestStoreOf<HomeFeature> {
    Shared(.account).withLock { $0 = signedIn ? Self.user : nil }
    Shared(.customLinks).withLock { $0 = links }
    Shared(.homeShowsWeather).withLock { $0 = true }
    Shared(.homeShowsPrayerTimes).withLock { $0 = true }
    Shared(.homeShowsEvents).withLock { $0 = true }
    Shared(.homeEventsGovernorate).withLock { $0 = "all" }
    let store = TestStore(initialState: HomeFeature.State()) {
      HomeFeature()
    } withDependencies: {
      $0.date = .constant(Date(timeIntervalSince1970: 1_796_000_000))
      $0.uuid = .incrementing
      HomeAnnouncementTests.failWidgets(&$0)
      $0.homeClient.saveAccountSettings = { patch in sent.withValue { $0.append(patch) } }
    }
    store.exhaustivity = .off
    return store
  }

  func add(_ draft: CustomLinkDraft, to store: TestStoreOf<HomeFeature>) async {
    await store.send(.addLinkTapped)
    await store.send(.destination(.presented(.linkForm(.binding(.set(\.draft, draft))))))
    await store.send(.destination(.presented(.linkForm(.saveTapped))))
  }

  @Test
  func aGuestsLinkStaysOnTheDevice() async {
    let sent = LockIsolated<[HomeAccountSettings]>([])
    let store = home(signedIn: false, sent: sent)

    await add(CustomLinkDraft(name: " الجزيرة ", url: "https://www.aljazeera.net"), to: store)
    await store.receive(\.destination.linkForm.delegate.save)
    await store.finish()

    let id = UUID(0).uuidString.lowercased()
    #expect(store.state.customLinks == [CustomLink(id: id, url: "https://www.aljazeera.net", name: "الجزيرة", icon: "")])
    #expect(store.state.destination == nil)
    #expect(sent.value.isEmpty)
  }

  @Test
  func aSignedInLinkGoesToTheAccountToo() async {
    let sent = LockIsolated<[HomeAccountSettings]>([])
    let store = home(signedIn: true, links: [Self.link], sent: sent)

    await add(CustomLinkDraft(name: "عنب بلدي", url: "https://www.enabbaladi.net", icon: "🍇"), to: store)
    await store.receive(\.destination.linkForm.delegate.save)
    await store.finish()

    #expect(store.state.customLinks.count == 2)
    #expect(sent.value == [HomeAccountSettings(customLinks: store.state.customLinks)])
  }

  @Test
  func anAddressWithoutHTTPIsRefused() async {
    let sent = LockIsolated<[HomeAccountSettings]>([])
    let store = home(signedIn: true, sent: sent)

    await add(CustomLinkDraft(name: "الجزيرة", url: "aljazeera.net"), to: store)

    #expect(store.state.destination?.linkForm?.urlError == CustomLinkDraft.urlError)
    #expect(store.state.customLinks.isEmpty)
    #expect(sent.value.isEmpty)
  }

  @Test
  func deletingALinkSendsTheShorterList() async {
    let sent = LockIsolated<[HomeAccountSettings]>([])
    let store = home(signedIn: true, links: [Self.link], sent: sent)

    await store.send(.deleteLink("a"))
    await store.finish()

    #expect(store.state.customLinks.isEmpty)
    #expect(sent.value == [HomeAccountSettings(customLinks: [])])
  }

  @Test
  func aHiddenWidgetIsSentAsItsOwnKey() async {
    let sent = LockIsolated<[HomeAccountSettings]>([])
    let store = home(signedIn: true, sent: sent)

    await store.send(.widgetToggled(.weather, false))
    await store.finish()

    #expect(store.state.showsWeather == false)
    #expect(sent.value == [HomeAccountSettings(showWeather: false)])
  }

  @Test
  func theAccountsSettingsReplaceTheDevicesButNotItsEmoji() async {
    let sent = LockIsolated<[HomeAccountSettings]>([])
    var mine = Self.link
    mine.icon = "📰"
    let store = home(signedIn: true, links: [mine], sent: sent)
    let theirs = HomeAccountSettings(
      customLinks: [CustomLink(id: "a", url: "https://aljazeera.net", name: "الجزيرة نت")],
      showWeather: false,
      eventsGovernorate: "aleppo"
    )

    await store.send(.accountSettingsLoaded(theirs, accountID: Self.user.id))
    await store.finish()

    #expect(store.state.customLinks == [CustomLink(id: "a", url: "https://aljazeera.net", name: "الجزيرة نت", icon: "📰")])
    #expect(store.state.showsWeather == false)
    #expect(store.state.showsEvents == true)
    #expect(store.state.eventsGovernorate == "aleppo")
    #expect(store.state.syncedAccountID == Self.user.id)
    #expect(sent.value.isEmpty)
  }

  @Test
  func anAnswerForAnotherAccountIsIgnored() async {
    let sent = LockIsolated<[HomeAccountSettings]>([])
    let store = home(signedIn: true, links: [Self.link], sent: sent)

    await store.send(.accountSettingsLoaded(HomeAccountSettings(customLinks: []), accountID: 99))

    #expect(store.state.customLinks == [Self.link])
    #expect(store.state.syncedAccountID == nil)
  }
}
