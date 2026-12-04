import ComposableArchitecture
import SwiftUI

// The Roznama's lists: the year's holidays, the events, and the decree's notes.

private enum RoznamaLinks {
  static let decree = URL(string: "https://sana.sy/presidency/2299819/")!
  static let f3alia = URL(string: "https://app.f3alia.com")!
}

// MARK: - Holidays

struct RoznamaHolidaysSection: View {
  let store: StoreOf<RoznamaFeature>
  let now: Date

  var body: some View {
    let today = SyriaCalendar.startOfDay(now)
    let year = SyriaCalendar.year(now)
    let holidays = Holidays.forYear(year).filter { !store.hidePassedHolidays || $0.date >= today }
    Section {
      Toggle("إخفاء العطل المنقضية", isOn: Binding(
        get: { store.hidePassedHolidays },
        set: { _ in store.send(.hidePassedHolidaysToggled) }
      ))
      if holidays.isEmpty {
        Text("لا توجد عطلات رسمية متبقية لهذا العام.").foregroundStyle(.secondary)
      }
      ForEach(holidays) { holiday in
        HolidayRow(holiday: holiday, daysLeft: SyriaCalendar.days(from: now, to: holiday.date))
      }
    } header: {
      Text("العطل الرسمية في سوريا (\(String(year))م)")
    } footer: {
      Text("المصدر: المرسوم رقم 188 لعام 2025. تواريخ الأعياد الدينية تقريبية وتتبع رؤية الهلال.")
    }
  }
}

private struct HolidayRow: View {
  let holiday: Holiday
  let daysLeft: Int

  var body: some View {
    HStack(spacing: 12) {
      VStack(alignment: .leading, spacing: 4) {
        HStack(spacing: 8) {
          Text(holiday.name)
            .font(.body.weight(.semibold))
            .foregroundStyle(daysLeft < 0 ? .secondary : .primary)
          if holiday.isNew {
            Pill(text: "جديد", color: .green)
          }
        }
        Text(SyriaCalendar.label(holiday.date))
          .font(.caption.weight(.semibold))
          .foregroundStyle(.secondary)
        Text(holiday.detail)
          .font(.caption)
          .foregroundStyle(.secondary)
      }
      Spacer()
      if daysLeft < 0 {
        Text("منقضية").font(.caption).foregroundStyle(.secondary)
      } else if daysLeft == 0 {
        Pill(text: "اليوم")
      } else {
        Pill(text: "متبقٍ \(RoznamaText.days(daysLeft))")
      }
    }
    .accessibilityElement(children: .combine)
  }
}

// MARK: - Events

struct RoznamaEventsSection: View {
  let store: StoreOf<RoznamaFeature>
  let now: Date

  var body: some View {
    Section {
      Toggle("باقي المحافظات", isOn: Binding(
        get: { store.allGovernorateEvents },
        set: { _ in store.send(.allGovernorateEventsToggled) }
      ))
      if store.events != nil {
        let upcoming = store.state.upcomingEvents(on: now)
        if upcoming.isEmpty {
          Text(store.allGovernorateEvents ? "لا توجد فعاليات قادمة مسجلة حالياً." : "لا توجد فعاليات قادمة مسجلة حالياً في هذه المحافظة.")
            .foregroundStyle(.secondary)
          if !store.allGovernorateEvents {
            Button("تصفح الفعاليات في باقي المحافظات") { store.send(.allGovernorateEventsToggled) }
          }
        }
        ForEach(upcoming, id: \.id) { event in
          Link(destination: event.link) {
            EventRow(event: event)
          }
          .tint(.primary)
        }
      } else {
        switch store.eventsLoading {
        case .failed:
          Button("فشل تحميل الفعاليات. إعادة المحاولة") { store.send(.retryEventsTapped) }
        default:
          ProgressView().frame(maxWidth: .infinity)
        }
      }
      Link(destination: RoznamaLinks.f3alia) {
        Label("عرض المزيد في المصدر", systemImage: "arrow.up.forward.square")
      }
    } header: {
      Text("الفعاليات القادمة في \(store.allGovernorateEvents ? "باقي المحافظات" : store.governorate.nameAr)")
    } footer: {
      VStack(alignment: .leading, spacing: 4) {
        if store.events?.isFallback == true, !store.allGovernorateEvents {
          Text("لا فعاليات في \(store.governorate.nameAr)، فهذه من محافظات أخرى.")
        }
        Text("المصدر: منصة فعالية (F3alia) للأحداث والفعاليات.")
      }
    }
  }
}

private struct EventRow: View {
  let event: TodayEvent

  var body: some View {
    VStack(alignment: .leading, spacing: 4) {
      Text(event.name).font(.body.weight(.medium)).multilineTextAlignment(.leading)
      HStack(spacing: 6) {
        if event.isFree {
          Pill(text: "مجاني", color: .green)
        } else {
          Pill(text: "\((event.ticketPrice ?? 0).formatted(.number.locale(Locale(identifier: "en_US")))) ل.س")
        }
        if let category = event.category.nonEmpty {
          Pill(text: category, color: .secondary)
        }
      }
      Label(event.summary, systemImage: "calendar")
        .font(.caption)
        .foregroundStyle(.secondary)
      if let place = event.isOnline ? "عبر الإنترنت" : Optional(event.address).nonEmpty {
        Label(place, systemImage: event.isOnline ? "globe" : "mappin")
          .font(.caption)
          .foregroundStyle(.secondary)
          .lineLimit(2)
      }
    }
    .padding(.vertical, 2)
    .accessibilityElement(children: .combine)
  }
}

extension TodayEvent {
  /// The event's page when it is a web link, else the platform's home (the
  /// web's `safeEventUrl`).
  var link: URL {
    guard
      let page = URL(string: url.trimmingCharacters(in: .whitespaces)),
      let scheme = page.scheme?.lowercased(),
      scheme == "http" || scheme == "https"
    else { return RoznamaLinks.f3alia }
    return page
  }

  /// `حلب • الجمعة، 4 كانون الأول 2026 • 18:00`, as the web lists it.
  var summary: String {
    let place = SyrianGovernorate.nameAr(forEventProvince: province) ?? provinceName
    let date = SyriaCalendar.parseISODay(eventDate).map { SyriaCalendar.label($0, weekday: true) } ?? eventDate
    return [place, date, eventTime.nonEmpty.map { String($0.prefix(5)) } ?? ""]
      .filter { !$0.isEmpty }
      .joined(separator: " • ")
  }
}

// MARK: - The decree

/// The web's note on what decree 188 of 2025 added and removed.
struct RoznamaDecreeSection: View {
  var body: some View {
    Section {
      VStack(alignment: .leading, spacing: 8) {
        Label("ملاحظات حول تعديلات العطل الرسمية (المرسوم 188 لعام 2025)", systemImage: "info.circle")
          .font(.subheadline.weight(.semibold))
        Text(
          "أعاد المرسوم تنظيم التقويم الوطني بإدراج أعياد جديدة (عيد الثورة السورية 18 آذار، وعيد التحرير الوطني 8 كانون الأول تخليداً لسقوط الاستبداد في 8 ديسمبر 2024). وفي المقابل، أُلغيت رسمياً عطل النظام البائد السابقة (انقلاب 8 آذار، ذكرى حرب تشرين 6 تشرين الأول، عيد الشهداء 6 أيار، وعطلة عيد المعلم كعطلة عامة للدولة) لتأسيس روزنامة وطنية جامعة بعيدة عن رموز عهد الاستبداد."
        )
        .font(.footnote)
        .foregroundStyle(.secondary)
      }
      .padding(.vertical, 4)
      Link(destination: RoznamaLinks.decree) {
        Label("تصفح نص المرسوم رقم 188 على الرئاسة العامة لوكالة سانا", systemImage: "arrow.up.forward.square")
      }
    }
  }
}
