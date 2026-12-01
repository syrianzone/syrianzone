package zone.syrian.android.core.util

/**
 * The web's `normalizeArabic` (resources/js/Lib/arabic.ts), which the server
 * mirrors in `ArabicSearch::fold()`: lowercased, no harakat or tatweel, one
 * alef, ه for ة, ي for ى and ئ, و for ؤ, no apostrophes, dashes as spaces,
 * transliteration marks folded, single spaces. So أحمد finds احمد.
 */
fun String.normalizedArabic(): String {
    val out = StringBuilder(length)
    for (char in lowercase().trim()) {
        when (char) {
            in 'ً'..'ٟ', 'ٰ', 'ـ' -> Unit
            'أ', 'إ', 'آ', 'ٱ' -> out.append('ا')
            'ة' -> out.append('ه')
            'ى', 'ئ' -> out.append('ي')
            'ؤ' -> out.append('و')
            '\'', '`', '’', '‘' -> Unit
            '-', '‐', '‑', '‒', '–', '—', '―' -> out.append(' ')
            else -> out.append(LATIN_FOLD[char] ?: char)
        }
    }
    return out.split(WHITESPACE).filter { it.isNotEmpty() }.joinToString(" ")
}

/** Whether this text contains [query], both sides normalised; an empty query matches everything. */
fun String?.matchesQuery(query: String): Boolean {
    val needle = query.normalizedArabic()
    return needle.isEmpty() || (this ?: "").normalizedArabic().contains(needle)
}

private val WHITESPACE = Regex("\\s+")

private val LATIN_FOLD =
    mapOf(
        'ḥ' to 'h',
        'ẖ' to 'h',
        'ḫ' to 'h',
        'ḩ' to 'h',
        'ş' to 's',
        'ṣ' to 's',
        'ţ' to 't',
        'ṭ' to 't',
        'ā' to 'a',
        'ū' to 'u',
        'ī' to 'i',
    )
