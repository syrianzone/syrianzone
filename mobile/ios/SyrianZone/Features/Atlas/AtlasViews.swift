import ComposableArchitecture
import SwiftUI

// MARK: - Population layers

/// The website's panel for population, displacement and returns: the
/// governorates' total, the dataset, the comparison, the table, and the
/// governorate guides.
struct AtlasPopulationSections: View {
  @Bindable var store: StoreOf<AtlasFeature>

  var body: some View {
    if store.layer == .population, let total = store.total {
      Section {
        LabeledContent("إجمالي سكان المحافظات") {
          Text(AtlasNumber.grouped(total.value)).font(.headline.monospacedDigit())
        }
      } footer: {
        Text([total.source.title, total.source.date].compactMap(\.self).joined(separator: " · "))
      }
    }

    if store.sources.count > 1 {
      Section("مصدر البيانات") {
        Picker("المصدر", selection: Binding(get: { store.source?.id }, set: { store.populationSource = $0 })) {
          ForEach(store.sources) { source in
            Text(source.label).tag(Optional(source.id))
          }
        }
        .pickerStyle(.menu)
      }
    }

    if store.compared.count == 2 {
      let first = store.compared[0]
      let second = store.compared[1]
      Section {
        HStack {
          Text(store.state.name(first)).bold()
          Spacer()
          Text("مقابل").font(.subheadline).foregroundStyle(.secondary)
          Spacer()
          Text(store.state.name(second)).bold()
        }
        ForEach([AtlasLayer.population, .idp, .returnees], id: \.self) { layer in
          AtlasComparisonRow(
            label: layer.label,
            first: store.state.figure(first, in: layer),
            second: store.state.figure(second, in: layer)
          )
        }
      } header: {
        HStack {
          Text("مقارنة المحافظات")
          Spacer()
          Button("إغلاق المقارنة", systemImage: "xmark.circle.fill") { store.send(.comparisonClosed) }
            .labelStyle(.iconOnly)
            .foregroundStyle(.secondary)
        }
      }
    }

    Section {
      ForEach(store.values) { item in
        let picked = store.compared.contains(item.id)
        Button {
          store.send(.compareTapped(item.id))
        } label: {
          HStack {
            Image(systemName: picked ? "checkmark.square.fill" : "square")
              .foregroundStyle(picked ? Color.accentColor : .secondary)
            Text(item.name).foregroundStyle(.primary).lineLimit(2)
            Spacer()
            Text(AtlasNumber.grouped(Int(item.value)))
              .font(.callout.monospacedDigit())
              .foregroundStyle(.secondary)
              .lineLimit(1)
          }
        }
        .accessibilityAddTraits(picked ? .isSelected : [])
      }
    } header: {
      HStack {
        Text("قائمة المحافظات")
        Spacer()
        if !store.compared.isEmpty {
          Text("تم اختيار \(store.compared.count)/2")
        }
      }
    } footer: {
      VStack(alignment: .leading, spacing: 4) {
        Text("اختر محافظتين للمقارنة بينهما.")
        if let source = store.source {
          Text([source.title, source.date].compactMap(\.self).joined(separator: " · "))
          if let url = source.url {
            Link("المصدر", destination: url)
          }
        }
      }
    }

    Section("أدلة المحافظات السورية") {
      ScrollView(.horizontal, showsIndicators: false) {
        HStack(spacing: 8) {
          ForEach(AtlasShape.all, id: \.id) { shape in
            RouteLink(state: .governorate(GovernorateDetailFeature.State(id: shape.id, name: store.state.name(shape.id)))) {
              Text(store.state.name(shape.id))
                .font(.subheadline)
                .padding(.horizontal, 12)
                .padding(.vertical, 6)
                .background(Color(.tertiarySystemFill), in: Capsule())
            }
            .buttonStyle(.plain)
          }
        }
        .padding(.vertical, 4)
      }
    }
    .chipRowSection()
  }
}

/// Two governorates' figures as bars that grow out from the middle, as on
/// the website.
private struct AtlasComparisonRow: View {
  let label: String
  let first: Int
  let second: Int

  var body: some View {
    let largest = Double(max(first, second, 1))
    VStack(spacing: 6) {
      HStack {
        Text(AtlasNumber.grouped(first))
        Spacer()
        Text(label).foregroundStyle(.secondary)
        Spacer()
        Text(AtlasNumber.grouped(second))
      }
      .font(.caption.monospacedDigit())
      HStack(spacing: 4) {
        bar(Double(first) / largest, toward: .trailing, color: .accentColor)
        bar(Double(second) / largest, toward: .leading, color: .accentColor.opacity(0.6))
      }
      .frame(height: 12)
    }
    .padding(.vertical, 4)
    .accessibilityElement(children: .ignore)
    .accessibilityLabel("\(label): \(AtlasNumber.grouped(first)) مقابل \(AtlasNumber.grouped(second))")
  }

  /// One half of the row. `toward` is the middle of the row.
  private func bar(_ fraction: Double, toward middle: Alignment, color: Color) -> some View {
    GeometryReader { proxy in
      Capsule()
        .fill(color)
        .frame(width: proxy.size.width * fraction)
        .frame(maxWidth: .infinity, alignment: middle)
    }
    .background(Color(.tertiarySystemFill), in: Capsule())
  }
}

// MARK: - Rainfall and climate

/// The governorates with rainfall years. A row opens its years.
struct AtlasRainfallSection: View {
  let store: StoreOf<AtlasFeature>

  var body: some View {
    Section {
      ForEach(store.values) { item in
        Button {
          store.send(.governorateTapped(item.id))
        } label: {
          AtlasRow(item: item, value: "\(AtlasNumber.fixed(item.value, 1)) ملم")
        }
      }
    } header: {
      Text("خريطة الأمطار")
    } footer: {
      Text("اختر محافظة من الخريطة أو من القائمة لعرض إحصائيات الأمطار التاريخية.")
    }
  }
}

/// The website's climate panel before a pick: the governorates, then the
/// report's findings and context.
struct AtlasEnvironmentSections: View {
  let store: StoreOf<AtlasFeature>

  var body: some View {
    if let environment = store.environment {
      Section {
        ForEach(store.values) { item in
          Button {
            store.send(.governorateTapped(item.id))
          } label: {
            AtlasRow(item: item, value: "\(AtlasNumber.plain(item.value))°")
          }
        }
      } header: {
        Text("البيانات البيئية لسوريا")
      } footer: {
        Text("اختر محافظة من الخريطة أو من القائمة لعرض التفاصيل.")
      }
      AtlasBullets(title: "النتائج الرئيسية", items: environment.summary.keyFindings)
      AtlasBullets(title: "التحديات المناخية", items: environment.countryLevel.climateContext.mainClimateChallenges)
      AtlasBullets(title: "الأحواض المائية الرئيسية", items: environment.countryLevel.climateContext.keyWaterBasins)
      AtlasBullets(title: "التوصيات", items: environment.summary.recommendations)
      Section {
        LabeledContent("التصنيف المناخي", value: environment.countryLevel.climateContext.classification)
        LabeledContent("المدن المحللة", value: "\(environment.summary.totalCitiesAnalyzed)")
      } footer: {
        Text("مصادر البيانات: \(environment.metadata.dataSources.joined(separator: "، "))")
      }
    } else {
      Section {
        ContentUnavailableView("البيانات البيئية", systemImage: "thermometer.sun", description: Text("لا تتوفر بيانات بيئية حالياً."))
      }
    }
  }
}

/// A list from the climate report. The climate service writes it in
/// English, so it reads left to right.
private struct AtlasBullets: View {
  let title: String
  let items: [String]

  var body: some View {
    if !items.isEmpty {
      Section(title) {
        ForEach(items, id: \.self) { item in
          Text(item)
            .font(.subheadline)
            .frame(maxWidth: .infinity, alignment: .leading)
            .environment(\.layoutDirection, .leftToRight)
        }
      }
    }
  }
}

private struct AtlasRow: View {
  let item: AtlasValue
  let value: String

  var body: some View {
    HStack {
      VStack(alignment: .leading, spacing: 2) {
        Text(item.name).font(.body.weight(.medium)).foregroundStyle(.primary).lineLimit(2)
        if let detail = item.detail {
          Text(detail).font(.caption).foregroundStyle(.secondary)
        }
      }
      Spacer()
      Text(value)
        .font(.callout.monospacedDigit().weight(.semibold))
        .foregroundStyle(.secondary)
        .lineLimit(1)
    }
    .accessibilityElement(children: .combine)
  }
}
