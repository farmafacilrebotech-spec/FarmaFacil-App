package solutions.farmafacil.kiosk.printer

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class KioskTicketBitmapTest {

    private fun payload(
        items: List<KioskTicketPayload.Item>,
        total: Double,
        status: String = "unpaid",
        qr: String = "https://app.farmafacil.solutions/k/p/abc123",
    ) = KioskTicketPayload(
        displayNumber = "0009",
        pharmacyName = "Farmacia Test",
        totalAmount = total,
        currency = "EUR",
        paymentStatus = status,
        items = items,
        qrPayload = qr,
    )

    @Test
    fun mapsTwoProductOrderWithBrandAndSinglePaymentMessage() {
        val content = KioskTicketBitmap.Content.fromPayload(
            payload(
                items = listOf(
                    KioskTicketPayload.Item("Champú", 1, 5.0, 5.0),
                    KioskTicketPayload.Item("Solar FPS50", 1, 7.5, 7.5),
                ),
                total = 12.5,
            ),
        )
        val texts = KioskTicketBitmap.visibleTexts(content)

        assertEquals(KioskTicketBitmap.BRAND, content.brand)
        assertTrue(texts.contains("FARMAFÁCIL"))
        assertEquals("Farmacia Test", content.pharmacyName)
        assertEquals("Pedido 0009", content.headline)
        assertEquals("0009", content.ticketNumber)
        assertEquals(2, content.items.size)
        assertEquals("1× Champú", content.items[0].left)
        assertEquals("5,00 €", content.items[0].right)
        assertNull(content.items[0].detail)
        assertEquals("1× Solar FPS50", content.items[1].left)
        assertEquals("7,50 €", content.items[1].right)
        assertEquals("TOTAL: 12,50 €", content.totalLabel)

        assertEquals(listOf("FARMAFÁCIL", "Farmacia Test", "Pedido 0009"), texts.take(3))
        assertTrue(texts.contains("TOTAL: 12,50 €"))

        assertNull(content.paymentLine)
        assertEquals(listOf("Pago pendiente en mostrador"), content.footerLines)
        assertEquals(1, texts.count { it == "Pago pendiente en mostrador" })
        assertFalse(texts.contains("Pago: Sin cobrar"))
        assertFalse(texts.contains("Tu farmacia, más cerca de tus clientes"))
        assertEquals(KioskTicketBitmap.SLOGAN, texts.last())
        assertFalse(texts.contains("PRUEBA GRANDE V2"))
        assertEquals(2, texts.count { it.startsWith("1× ") })
    }

    @Test
    fun quantityGreaterThanOneShowsUnitAndLineTotal() {
        val content = KioskTicketBitmap.Content.fromPayload(
            payload(
                items = listOf(
                    KioskTicketPayload.Item("Producto", 2, 7.93, 15.86),
                ),
                total = 15.86,
            ),
        )
        assertEquals("2× Producto", content.items[0].left)
        assertEquals("15,86 €", content.items[0].right)
        assertEquals("7,93 € / ud.", content.items[0].detail)
    }

    @Test
    fun zeroPriceItemsShowPendingValuation() {
        val content = KioskTicketBitmap.Content.fromPayload(
            payload(
                items = listOf(
                    KioskTicketPayload.Item("Receta A", 2, 0.0, 0.0),
                    KioskTicketPayload.Item("Agua", 1, 1.0, 1.0),
                ),
                total = 1.0,
            ),
        )
        val texts = KioskTicketBitmap.visibleTexts(content)
        assertEquals("Pendiente de valoración", content.items[0].right)
        assertEquals("1,00 €", content.items[1].right)
        assertFalse(texts.contains("0,00 €"))
        assertEquals("SUBTOTAL: 1,00 €", content.totalLabel)
        assertTrue(texts.contains("Importe definitivo pendiente de valoración"))

        val allPending = KioskTicketBitmap.Content.fromPayload(
            payload(
                items = listOf(KioskTicketPayload.Item("Receta", 1, 0.0, 0.0)),
                total = 0.0,
            ),
        )
        assertEquals("SUBTOTAL: 0,00 €", allPending.totalLabel)
        assertTrue(
            KioskTicketBitmap.visibleTexts(allPending)
                .contains("Importe definitivo pendiente de valoración"),
        )
        assertFalse(allPending.totalLabel.contains("TOTAL"))
    }

    @Test
    fun sloganAndQrCaptionPresentWhenQrPayloadSet() {
        val content = KioskTicketBitmap.Content.fromPayload(
            payload(
                items = listOf(KioskTicketPayload.Item("Agua", 1, 1.0, 1.0)),
                total = 1.0,
            ),
        )
        val texts = KioskTicketBitmap.visibleTexts(content)
        assertEquals("https://app.farmafacil.solutions/k/p/abc123", content.qrPayload)
        assertTrue(texts.contains("Escanea para consultar el estado de tu pedido"))
        assertEquals("Gracias por confiar en tu farmacia", texts.last())
        assertTrue(
            texts.indexOf("Escanea para consultar el estado de tu pedido")
                < texts.indexOf(KioskTicketBitmap.SLOGAN),
        )
    }

    @Test
    fun qrBlockSkippedWhenQrPayloadBlank() {
        val content = KioskTicketBitmap.Content.fromPayload(
            payload(
                items = listOf(KioskTicketPayload.Item("Agua", 1, 1.0, 1.0)),
                total = 1.0,
                qr = "",
            ),
        )
        val texts = KioskTicketBitmap.visibleTexts(content)
        assertEquals("", content.qrPayload)
        assertFalse(texts.contains("Escanea para consultar el estado de tu pedido"))
        assertTrue(texts.contains("Gracias por confiar en tu farmacia"))
        assertNull(KioskTicketQr.encodeMatrix(content.qrPayload))
    }

    @Test
    fun qrEncodesPayloadIntoMatrixWithCrispModules() {
        val matrix = KioskTicketQr.encodeMatrix("https://app.farmafacil.solutions/k/p/abc123")
        assertNotNull(matrix)
        matrix!!
        assertEquals(matrix.width, matrix.height)
        assertTrue(matrix.width >= 21)

        val printable = 576
        val target = KioskTicketQr.targetSize(printable, printable - 48)
        val ratio = KioskTicketQr.bitmapSize(matrix.width, target).toFloat() / printable
        assertTrue("qr ratio=$ratio", ratio in 0.40f..0.55f)
        assertTrue(KioskTicketQr.moduleScale(matrix.width, target) >= 4)
    }

    @Test
    fun paidTicketHasNoPendingFooter() {
        val content = KioskTicketBitmap.Content.fromPayload(
            payload(
                items = listOf(KioskTicketPayload.Item("Agua", 1, 1.0, 1.0)),
                total = 1.0,
                status = "paid",
            ),
        )
        assertEquals("Pago: Cobrado", content.paymentLine)
        assertTrue(content.footerLines.isEmpty())
        assertFalse(KioskTicketBitmap.visibleTexts(content).contains("Pago pendiente en mostrador"))
    }

    @Test
    fun paymentStatusLabelsMatchKioskReadableCopy() {
        assertEquals("Sin cobrar", KioskTicketBitmap.paymentStatusLabel("unpaid"))
        assertEquals("Pendiente de confirmar", KioskTicketBitmap.paymentStatusLabel("pending_confirmation"))
        assertEquals("Cobrado", KioskTicketBitmap.paymentStatusLabel("paid"))
        assertEquals("Reembolsado", KioskTicketBitmap.paymentStatusLabel("refunded"))
        assertEquals("Exento", KioskTicketBitmap.paymentStatusLabel("waived"))
        assertNull(KioskTicketBitmap.formatPaymentLine("unpaid"))
        assertEquals(listOf("Pago pendiente en mostrador"), KioskTicketBitmap.paymentFooterLines("unpaid"))
    }

    @Test
    fun formatMoneyUsesEuroSignForEur() {
        assertEquals("12,50 €", KioskTicketBitmap.formatMoney(12.5, "EUR"))
        assertEquals("4,00 USD", KioskTicketBitmap.formatMoney(4.0, "USD"))
    }

    @Test
    fun sampleDebugV2KeepsPhysicalMarkerWithBrand() {
        val sample = KioskTicketBitmap.Content.sampleDebugV2()
        val texts = KioskTicketBitmap.visibleTexts(sample)
        assertEquals("PRUEBA GRANDE V2", sample.headline)
        assertEquals(KioskTicketBitmap.BRAND, sample.brand)
        assertEquals("FF-0001", sample.ticketNumber)
        assertEquals("TOTAL: 12,50 €", sample.totalLabel)
        assertNull(sample.paymentLine)
        assertEquals(listOf("Pago pendiente en mostrador"), sample.footerLines)
        assertEquals(2, sample.items.size)
        assertTrue(texts.contains("PRUEBA GRANDE V2"))
        assertTrue(texts.contains("FARMAFÁCIL"))
        assertTrue(texts.contains("Escanea para consultar el estado de tu pedido"))
        assertTrue(texts.contains("Gracias por confiar en tu farmacia"))
        assertFalse(texts.contains("Tu farmacia, más cerca de tus clientes"))
        assertFalse(texts.any { it.contains("Raster ES test") })
        assertFalse(texts.any { it.contains("Prueba raster ICOD") })
        val real = KioskTicketBitmap.Content.fromPayload(
            payload(
                items = listOf(KioskTicketPayload.Item("Agua", 1, 1.0, 1.0)),
                total = 1.0,
                status = "paid",
                qr = "q",
            ),
        )
        assertFalse(KioskTicketBitmap.visibleTexts(real).contains("PRUEBA GRANDE V2"))
        assertEquals("Pago: Cobrado", real.paymentLine)
    }

    @Test
    fun logoTargetSizeLeavesSideMargins() {
        val w = IcodPrintableWidth.SDK_58MM_PRINTABLE_DOTS
        val logo = KioskTicketBitmap.logoTargetSize(w)
        assertTrue(logo in 96 until w)
        assertTrue(logo >= (w * 0.4f).toInt())
        assertTrue(w - logo >= 16)
    }

    @Test
    fun debugFacadeUsesSameSampleMarkers() {
        val sample = KioskTicketBitmap.Content.sampleDebugV2()
        assertEquals(DebugSizeTicketBitmap.MARKER_TITLE, sample.headline)
        assertEquals(DebugSizeTicketBitmap.MARKER_BRAND, sample.brand)
        assertEquals(DebugSizeTicketBitmap.MARKER_TICKET, sample.ticketNumber)
        assertEquals(DebugSizeTicketBitmap.MARKER_TOTAL, sample.totalLabel)
    }
}
