package zone.syrian.android.core.ui

import org.junit.Assert.assertEquals
import org.junit.Test

class WhatsAppNumberTest {
    @Test
    fun localSyrianMobileGainsCountryCode() = assertEquals("963969909062", ExternalActions.whatsAppNumber("0969909062"))

    @Test
    fun internationalPrefixesAreDropped() {
        assertEquals("963989860267", ExternalActions.whatsAppNumber("+963 989 860 267"))
        assertEquals("963989860267", ExternalActions.whatsAppNumber("00963989860267"))
    }

    @Test
    fun landlinesAreLeftAlone() = assertEquals("0112345678", ExternalActions.whatsAppNumber("011-2345678"))
}
