package zone.syrian.android.core.util

import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File

class ArabicTest {
    @Serializable
    data class Case(
        val note: String,
        val input: String,
        val fold: String,
    )

    /** The cases the web (arabic.ts) and the server (ArabicSearch::fold) also assert. */
    @Test
    fun foldsLikeTheWebAndTheServer() {
        val file = File("../../../resources/data/search-fold.json")
        val cases = Json.decodeFromString<List<Case>>(file.readText())
        assertTrue(cases.isNotEmpty())
        cases.forEach { assertEquals(it.note, it.fold, it.input.normalizedArabic()) }
    }

    @Test
    fun matchesAcrossSpellings() {
        assertTrue("مدرسة أحمد".matchesQuery("احمد"))
        assertTrue("الإسعاف".matchesQuery("اسعاف"))
        assertTrue(null.matchesQuery(""))
    }
}
