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
  static let other = CustomLink(id: "b", url: "https://www.enabbaladi.net", name: "عنب بلدي")

  let clock = TestClock()
  let sent = LockIsolated<[HomeAccountSettings]>([])

  /// Home with the given device state. The widgets' requests fail. A read
  /// of the account answers `account` after `readTime`, and fails when
  /// `account` is nil. A save takes `saveTime`. `synced` means that the
  /// device already holds the account's links.
  func home(
    signedIn: Bool,
    synced: Bool = false,
    links: [CustomLink] = [],
    account: HomeAccountSettings? = nil,
    readTime: Duration = .zero,
    saveTime: Duration = .zero
  ) -> TestStoreOf<HomeFeature> {
    Shared(.account).withLock { $0 = signedIn ? Self.user : nil }
    Shared(.customLinks).withLock { $0 = links }
    Shared(.homeShowsWeather).withLock { $0 = true }
    Shared(.homeShowsPrayerTimes).withLock { $0 = true }
    Shared(.homeShowsEvents).withLock { $0 = true }
    Shared(.homeEventsGovernorate).withLock { $0 = "all" }
    Shared(.roznamaGovernorate).withLock { $0 = .damascus }
    var state = HomeFeature.State()
    state.syncedAccountID = synced ? Self.user.id : nil
    let clock = clock
    let sent = sent
    let store = TestStore(initialState: state) {
      HomeFeature()
    } withDependencies: {
      $0.continuousClock = clock
      $0.date = .constant(Date(timeIntervalSince1970: 1_796_000_000))
      $0.uuid = .incrementing
      HomeAnnouncementTests.failWidgets(&$0)
      $0.announcementClient.current = { throw URLError(.notConnectedToInternet) }
      $0.accountClient.savedPlaces = { [] }
      $0.accountClient.setPlaceSaved = { _, _ in }
      $0.homeClient.accountSettings = {
        if readTime > .zero {
          try await clock.sleep(for: readTime)
        }
        guard let account else { throw URLError(.notConnectedToInternet) }
        return account
      }
      $0.homeClient.saveAccountSettings = { patch in
        if saveTime > .zero {
          try await clock.sleep(for: saveTime)
        }
        sent.withValue { $0.append(patch) }
      }
    }
    store.exhaustivity = .off
    return store
  }

  func add(_ draft: CustomLinkDraft, to store: TestStoreOf<HomeFeature>) async {
    await store.send(.addLinkTapped)
    await store.send(.destination(.presented(.linkForm(.binding(.set(\.draft, draft))))))
    await store.send(.destination(.presented(.linkForm(.saveTapped))))
  }

  /// The half second of quiet after the last change, then every request.
  func settle(_ store: TestStoreOf<HomeFeature>) async {
    await clock.advance(by: .milliseconds(500))
    await store.finish()
  }

  @Test
  func aGuestsLinkStaysOnTheDevice() async {
    let store = home(signedIn: false)

    await add(CustomLinkDraft(name: " الجزيرة ", url: "https://www.aljazeera.net"), to: store)
    await store.receive(\.destination.linkForm.delegate.save)
    await settle(store)

    let id = UUID(0).uuidString.lowercased()
    #expect(store.state.customLinks == [CustomLink(id: id, url: "https://www.aljazeera.net", name: "الجزيرة", icon: "")])
    #expect(store.state.destination == nil)
    #expect(sent.value.isEmpty)
  }

  @Test
  func aSignedInLinkGoesToTheAccountToo() async {
    let store = home(signedIn: true, synced: true, links: [Self.link])

    await add(CustomLinkDraft(name: "عنب بلدي", url: "https://www.enabbaladi.net", icon: "🍇"), to: store)
    await store.receive(\.destination.linkForm.delegate.save)
    await settle(store)

    #expect(store.state.customLinks.count == 2)
    #expect(sent.value == [HomeAccountSettings(customLinks: store.state.customLinks)])
  }

  @Test
  func anAddressWithoutHTTPIsRefused() async {
    let store = home(signedIn: true, synced: true)

    await add(CustomLinkDraft(name: "الجزيرة", url: "aljazeera.net"), to: store)

    #expect(store.state.destination?.linkForm?.urlError == CustomLinkDraft.urlError)
    #expect(store.state.customLinks.isEmpty)
    #expect(sent.value.isEmpty)
  }

  @Test
  func deletingALinkSendsTheShorterList() async {
    let store = home(signedIn: true, synced: true, links: [Self.link])

    await store.send(.deleteLink("a"))
    await settle(store)

    #expect(store.state.customLinks.isEmpty)
    #expect(sent.value == [HomeAccountSettings(customLinks: [])])
  }

  @Test
  func aHiddenWidgetIsSentAsItsOwnKey() async {
    let store = home(signedIn: true, synced: true)

    await store.send(.widgetToggled(.weather, false))
    await settle(store)

    #expect(store.state.showsWeather == false)
    #expect(sent.value == [HomeAccountSettings(showWeather: false)])
  }

  @Test
  func theTimesGovernorateGoesToTheAccount() async {
    let store = home(signedIn: true, synced: true)

    await store.send(.governorateSelected(.aleppo))
    await settle(store)

    #expect(store.state.governorate == .aleppo)
    #expect(sent.value == [HomeAccountSettings(governorate: "aleppo")])
  }

  @Test
  func theAccountsSettingsReplaceTheDevicesButNotItsEmoji() async {
    var mine = Self.link
    mine.icon = "📰"
    let store = home(signedIn: true, links: [mine])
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
    let store = home(signedIn: true, links: [Self.link])

    await store.send(.accountSettingsLoaded(HomeAccountSettings(customLinks: []), accountID: 99))
    await store.finish()

    #expect(store.state.customLinks == [Self.link])
    #expect(store.state.syncedAccountID == nil)
  }

  // MARK: - The account's list comes first

  @Test
  func aLinkWaitsForTheAccountsListBeforeItIsSent() async {
    // Signed in from the sheet, or the launch read failed: the device has
    // not read the account's links, and the account holds one.
    let store = home(signedIn: true, account: HomeAccountSettings(customLinks: [Self.link]))

    await add(CustomLinkDraft(name: "عنب بلدي", url: "https://www.enabbaladi.net"), to: store)
    await store.receive(\.destination.linkForm.delegate.save)
    await settle(store)

    let added = CustomLink(id: UUID(0).uuidString.lowercased(), url: "https://www.enabbaladi.net", name: "عنب بلدي", icon: "")
    #expect(store.state.customLinks == [Self.link, added])
    #expect(sent.value == [HomeAccountSettings(customLinks: [Self.link, added])])
  }

  @Test
  func withoutTheAccountsListOnlyTheOtherChangesGo() async {
    let store = home(signedIn: true)

    await add(CustomLinkDraft(name: "عنب بلدي", url: "https://www.enabbaladi.net"), to: store)
    await store.receive(\.destination.linkForm.delegate.save)
    await store.send(.widgetToggled(.weather, false))
    await settle(store)

    #expect(store.state.customLinks.count == 1)
    #expect(store.state.linkEdits.count == 1)
    #expect(sent.value == [HomeAccountSettings(showWeather: false)])
  }

  @Test
  func signingInFromTheSettingsSheetReadsTheAccount() async {
    let store = home(signedIn: false, account: HomeAccountSettings(customLinks: [Self.link]))

    await store.send(.settingsTapped)
    await store.send(.destination(.presented(.settings(.account(.signedIn(Self.user))))))
    await store.receive(\.accountSettingsLoaded)
    await store.finish()

    #expect(store.state.account?.id == Self.user.id)
    #expect(store.state.syncedAccountID == Self.user.id)
    #expect(store.state.customLinks == [Self.link])
  }

  @Test
  func comingBackReadsTheAccountsLinksAgain() async {
    // The website added a link while the app was in the background.
    let store = home(
      signedIn: true,
      synced: true,
      links: [Self.link],
      account: HomeAccountSettings(customLinks: [Self.link, Self.other])
    )

    await store.send(.becameActive)
    await store.finish()
    #expect(store.state.customLinks == [Self.link, Self.other])

    await store.send(.deleteLink("a"))
    await settle(store)

    #expect(sent.value == [HomeAccountSettings(customLinks: [Self.other])])
  }

  // MARK: - One request at a time

  @Test
  func aBurstOfChangesIsOneRequest() async {
    let store = home(signedIn: true, synced: true)

    await store.send(.widgetToggled(.weather, false))
    await clock.advance(by: .milliseconds(400))
    await store.send(.widgetToggled(.prayerTimes, false))
    await store.send(.eventsGovernorateSelected("aleppo"))
    await clock.advance(by: .milliseconds(400))
    #expect(sent.value.isEmpty)
    await settle(store)

    #expect(sent.value == [HomeAccountSettings(showWeather: false, showPrayerTimes: false, eventsGovernorate: "aleppo")])
  }

  @Test
  func aSaveWaitsForTheOneBeforeIt() async {
    let store = home(signedIn: true, synced: true, saveTime: .seconds(1))

    await store.send(.widgetToggled(.weather, false))
    await clock.advance(by: .milliseconds(500))
    await store.receive(\.saveDue)
    await store.send(.widgetToggled(.weather, true))
    await clock.advance(by: .milliseconds(500))
    await store.receive(\.saveDue)

    // The first save is still on its way, so the second change waits.
    #expect(store.state.talksToAccount)
    #expect(store.state.unsaved == HomeAccountSettings(showWeather: true))
    #expect(sent.value.isEmpty)

    await clock.advance(by: .seconds(1))
    await store.receive(\.accountSaveEnded)
    await clock.advance(by: .seconds(1))
    await store.receive(\.accountSaveEnded)
    await store.finish()

    #expect(sent.value == [HomeAccountSettings(showWeather: false), HomeAccountSettings(showWeather: true)])
  }

  @Test
  func aReadOnItsWayDoesNotUndoANewerChange() async {
    // The account shows the weather. The person hides it while the read is
    // on its way.
    let store = home(signedIn: true, account: HomeAccountSettings(showWeather: true), readTime: .seconds(1))

    await store.send(.becameActive)
    await store.send(.widgetToggled(.weather, false))
    await clock.advance(by: .seconds(1))
    await store.receive(\.accountSettingsLoaded)
    await settle(store)

    #expect(store.state.showsWeather == false)
    #expect(sent.value == [HomeAccountSettings(showWeather: false)])
  }

  // MARK: - Search entry

  @Test
  func theSearchEntryOpensAFieldReadyToType() async throws {
    var state = AppFeature.State()
    try state.search.path.append(#require(Route.State(url: URL(string: "https://syrian.zone/crossings")!)))
    let store = TestStore(initialState: state) { AppFeature() }
    store.exhaustivity = .off

    await store.send(.home(.searchTapped))

    #expect(store.state.selectedTab == .search)
    #expect(store.state.search.path.isEmpty)
    #expect(store.state.search.isSearching)
  }
}
