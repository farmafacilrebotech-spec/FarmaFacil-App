package solutions.farmafacil.kiosk.printer

import android.graphics.Bitmap

/**
 * Facade debug sobre [KioskTicketBitmap] (mismo renderer de producción + logo).
 * Marcadores inequívocos para comprobar en papel que se instaló el build correcto.
 * Marca solo en el logo circular (sin línea de texto FARMAFÁCIL).
 */
object DebugSizeTicketBitmap {

    const val MARKER_TITLE = "PRUEBA GRANDE V2"
    const val MARKER_BRAND = KioskTicketBitmap.BRAND
    const val MARKER_BRAND_IN_LOGO = true
    const val MARKER_TICKET = "FF-0001"
    const val MARKER_TOTAL = "TOTAL: 20,50 €"

    fun render(widthDots: Int, logo: Bitmap? = null): Bitmap {
        return KioskTicketBitmap.render(
            widthDots,
            KioskTicketBitmap.Content.sampleDebugV2(),
            logo,
        )
    }
}
