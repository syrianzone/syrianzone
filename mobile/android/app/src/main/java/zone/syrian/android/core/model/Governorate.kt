package zone.syrian.android.core.model

/**
 * The fourteen governorates, by the API's slugs, in the web picker's order
 * (resources/data/governorates.json). Prayer times, weather and events are
 * all asked for by governorate.
 */
enum class Governorate(
    val slug: String,
    val nameAr: String,
) {
    Damascus("damascus", "دمشق"),
    RuralDamascus("rural-damascus", "ريف دمشق"),
    Aleppo("aleppo", "حلب"),
    Homs("homs", "حمص"),
    Hama("hama", "حماة"),
    Latakia("latakia", "اللاذقية"),
    Tartus("tartus", "طرطوس"),
    Idlib("idlib", "إدلب"),
    DeirEzZor("deir-ez-zor", "دير الزور"),
    Raqqa("raqqa", "الرقة"),
    Hasakah("hasakah", "الحسكة"),
    Daraa("daraa", "درعا"),
    Sweida("sweida", "السويداء"),
    Quneitra("quneitra", "القنيطرة"),
    ;

    companion object {
        fun fromSlug(slug: String?): Governorate = entries.firstOrNull { it.slug == slug } ?: Damascus

        /** The Arabic name for an event's F3alia province code (`LATTAKIA`). */
        fun nameForEventProvince(code: String?): String? =
            when (code) {
                "DAMASCUS" -> Damascus
                "ALEPPO" -> Aleppo
                "HOMS" -> Homs
                "HAMA" -> Hama
                "LATTAKIA" -> Latakia
                "TARTOUS" -> Tartus
                "DEIR_EZ_ZOR" -> DeirEzZor
                "IDLIB" -> Idlib
                "DARAA" -> Daraa
                "QUNEITRA" -> Quneitra
                "AS_SUWAYDA" -> Sweida
                "HASAKEH" -> Hasakah
                "RAQQA" -> Raqqa
                else -> null
            }?.nameAr
    }
}
