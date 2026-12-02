import Foundation

/// The website's shawarma tier list, `resources/js/Pages/Shawarma/Index.tsx`.
/// The logos stay on the website, in `public/assets/shawarma`.
struct ShawarmaTier: Equatable, Sendable {
  struct Spot: Equatable, Sendable {
    let name: String
    /// A file in `public/assets/shawarma`.
    let logo: String
    let link: String
    let network: Network

    var url: URL? {
      URL(string: link)
    }

    var logoURL: URL? {
      URL(string: "https://syrian.zone/assets/shawarma/\(logo)")
    }
  }

  enum Network: String, Sendable {
    case instagram = "Instagram"
    case facebook = "Facebook"
  }

  let rank: String
  let spots: [Spot]

  static let all = [
    ShawarmaTier(rank: "S", spots: [
      Spot(name: "Just Shawarma", logo: "just-shawarma.webp", link: "https://www.instagram.com/justshawarma.sy/", network: .instagram),
      Spot(name: "Alger", logo: "alager.webp", link: "https://www.instagram.com/shawrma.alaghr/", network: .instagram),
      Spot(name: "Check In", logo: "checkin.webp", link: "https://www.instagram.com/checkin.sy/", network: .instagram),
      Spot(name: "Sbenti", logo: "sbenti.webp", link: "https://www.facebook.com/p/Spenti-snak-100063744110605/", network: .facebook)
    ]),
    ShawarmaTier(rank: "A", spots: [
      Spot(name: "Kamal Ayash", logo: "Kamal-Ayash.webp", link: "https://www.instagram.com/kamalayash1/", network: .instagram),
      Spot(name: "Paprika", logo: "paprika.webp", link: "https://www.instagram.com/paprika.syria", network: .instagram)
    ]),
    ShawarmaTier(rank: "B", spots: [
      Spot(name: "Shawerha", logo: "SHAWERHA.webp", link: "https://www.instagram.com/shawerhaofficial/", network: .instagram),
      Spot(name: "Faruk", logo: "faruk.webp", link: "https://www.instagram.com/alfarouk.res/", network: .instagram),
      Spot(name: "Abu Rateb", logo: "abu-rateb.webp", link: "https://www.instagram.com/aburatebchicken", network: .instagram)
    ]),
    ShawarmaTier(rank: "C", spots: [
      Spot(name: "Alaga", logo: "alaga.webp", link: "https://www.facebook.com/alagha.Broast.shawarma/", network: .facebook)
    ])
  ]
}
