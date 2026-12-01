package solutions.farmafacil.kiosk.printer

import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.Rect
import android.graphics.RectF
import android.graphics.Typeface
import java.util.Locale
import kotlin.math.max
import kotlin.math.roundToInt

/**
 * Renderer de ticket kiosko (producción, papel 80 mm).
 *
 * Jerarquía aceptada (Pedido 0015 + cierre 0192):
 * logo circular (incluye marca) → farmacia → Pedido N → líneas →
 * TOTAL / SUBTOTAL / PENDIENTE DE VALORACIÓN → pago → QR → «Gracias…».
 */
object KioskTicketBitmap {

    /** Solo referencia; el logo monocromo ya incluye la marca (no se imprime). */
    const val BRAND = "FARMAFÁCIL"

    const val PENDING_VALUATION = "Pendiente de valoración"
    const val ALL_PENDING_TOTAL = "PENDIENTE DE VALORACIÓN"
    const val SUBTOTAL_PREFIX = "SUBTOTAL:"
    const val TOTAL_PREFIX = "TOTAL:"
    const val DEFINITIVE_PENDING = "Importe definitivo pendiente de valoración"
    const val PAYMENT_PENDING_COUNTER = "Pago pendiente en mostrador"
    const val QR_CAPTION = "Escanea para consultar el estado de tu pedido"
    const val SLOGAN = "Gracias por confiar en tu farmacia"

    /** Diámetro del logo ≈ 48 % del ancho imprimible. */
    private const val LOGO_WIDTH_RATIO = 0.48f

    data class ItemLine(
        val left: String,
        val right: String,
        /** p. ej. «7,93 € / ud.» cuando qty > 1. */
        val detail: String? = null,
    )

    /**
     * Contenido ya mapeado desde el payload (o muestra debug).
     * No recalcula importes ni reordena ítems.
     */
    data class Content(
        val headline: String,
        /** Vacío en producción: el logo ya incluye FARMAFÁCIL. */
        val brand: String = "",
        val pharmacyName: String,
        val ticketNumber: String,
        val items: List<ItemLine>,
        val totalLabel: String,
        val paymentLine: String? = null,
        val footerLines: List<String> = emptyList(),
        /** Contenido del QR; en blanco → no se dibuja el bloque QR. */
        val qrPayload: String = "",
        val qrCaption: String = QR_CAPTION,
        val slogan: String = SLOGAN,
    ) {
        companion object {
            /** Mapeo 1:1 del contrato [KioskTicketPayload] (orden de ítems preservado). */
            fun fromPayload(payload: KioskTicketPayload): Content {
                var pendingCount = 0
                var valuedCents = 0
                val items = payload.items.map { item ->
                    val pending = isPendingValuation(item)
                    if (pending) {
                        pendingCount += 1
                    } else {
                        valuedCents += (item.lineTotal * 100.0).roundToInt()
                    }
                    val detail = if (!pending && item.quantity > 1) {
                        "${formatMoney(item.unitPrice, payload.currency)} / ud."
                    } else {
                        null
                    }
                    ItemLine(
                        left = "${item.quantity}× ${item.productName}",
                        right = if (pending) {
                            PENDING_VALUATION
                        } else {
                            formatMoney(item.lineTotal, payload.currency)
                        },
                        detail = detail,
                    )
                }
                val allPending = payload.items.isNotEmpty() && pendingCount == payload.items.size
                val anyPending = pendingCount > 0
                // Todo pendiente → sin importe 0,00 €. Mixto → SUBTOTAL. Todo valorado → TOTAL.
                val totalLabel = when {
                    allPending -> ALL_PENDING_TOTAL
                    anyPending -> "$SUBTOTAL_PREFIX ${formatMoney(valuedCents / 100.0, payload.currency)}"
                    else -> "$TOTAL_PREFIX ${formatMoney(payload.totalAmount, payload.currency)}"
                }
                val footers = buildList {
                    if (anyPending && !allPending) add(DEFINITIVE_PENDING)
                    addAll(paymentFooterLines(payload.paymentStatus))
                }
                return Content(
                    headline = "Pedido ${payload.displayNumber}",
                    brand = "",
                    pharmacyName = payload.pharmacyName,
                    ticketNumber = payload.displayNumber,
                    items = items,
                    totalLabel = totalLabel,
                    paymentLine = formatPaymentLine(payload.paymentStatus),
                    footerLines = footers,
                    qrPayload = payload.qrPayload,
                )
            }

            /**
             * Datos de ejemplo para la prueba física debug (mismo renderer).
             * «PRUEBA GRANDE V2» solo aquí — nunca en [fromPayload].
             */
            fun sampleDebugV2(): Content {
                return Content(
                    headline = "PRUEBA GRANDE V2",
                    brand = "",
                    pharmacyName = "Farmacia de prueba",
                    ticketNumber = "FF-0001",
                    items = listOf(
                        ItemLine("1× Crema hidratante facial", "8,00 €"),
                        ItemLine("1× Protector solar FPS50", "12,50 €"),
                    ),
                    totalLabel = "$TOTAL_PREFIX 20,50 €",
                    paymentLine = formatPaymentLine("unpaid"),
                    footerLines = paymentFooterLines("unpaid"),
                    qrPayload = "FARMAFACIL-DEBUG-QR",
                )
            }
        }
    }

    /** Importe 0 (precio unitario o total de línea) → pendiente de valoración. */
    fun isPendingValuation(item: KioskTicketPayload.Item): Boolean {
        return item.unitPrice <= 0.0 || item.lineTotal <= 0.0
    }

    /**
     * Etiqueta legible del estado de pago (misma semántica que [PAYMENT_STATUS_LABELS] web).
     * Nunca imprime el valor técnico crudo (`unpaid`, etc.).
     */
    fun paymentStatusLabel(status: String): String {
        return when (status.trim().lowercase(Locale.ROOT)) {
            "unpaid" -> "Sin cobrar"
            "pending_confirmation" -> "Pendiente de confirmar"
            "paid" -> "Cobrado"
            "refunded" -> "Reembolsado"
            "waived" -> "Exento"
            else -> status.trim().ifEmpty { "Sin cobrar" }
        }
    }

    private fun isUnpaid(status: String): Boolean {
        val s = status.trim().lowercase(Locale.ROOT)
        return s.isEmpty() || s == "unpaid"
    }

    /**
     * Línea de estado de pago. `null` si no está cobrado: el único mensaje es
     * [PAYMENT_PENDING_COUNTER] (ver [paymentFooterLines]).
     */
    fun formatPaymentLine(status: String): String? {
        if (isUnpaid(status)) return null
        return "Pago: ${paymentStatusLabel(status)}"
    }

    /** Mensaje único de pago cuando no se ha cobrado. */
    fun paymentFooterLines(status: String): List<String> {
        return if (isUnpaid(status)) listOf(PAYMENT_PENDING_COUNTER) else emptyList()
    }

    /** Textos visibles en orden de dibujo (para tests sin Canvas). */
    fun visibleTexts(content: Content): List<String> {
        return buildList {
            if (content.brand.isNotBlank()) add(content.brand)
            add(content.pharmacyName)
            add(content.headline)
            for (item in content.items) {
                add(item.left)
                add(item.right)
                item.detail?.let { add(it) }
            }
            add(content.totalLabel)
            content.paymentLine?.let { add(it) }
            addAll(content.footerLines)
            if (content.qrPayload.isNotBlank()) add(content.qrCaption)
            if (content.slogan.isNotBlank()) add(content.slogan)
        }
    }

    fun formatMoney(amount: Double, currency: String): String {
        val cents = (amount * 100.0).roundToInt()
        val whole = cents / 100
        val frac = kotlin.math.abs(cents % 100)
        val body = String.format(Locale.GERMANY, "%d,%02d", whole, frac)
        return if (currency.equals("EUR", ignoreCase = true)) "$body €" else "$body $currency"
    }

    fun logoTargetSize(widthDots: Int): Int {
        val w = widthDots.coerceIn(192, 832)
        return (w * LOGO_WIDTH_RATIO).roundToInt().coerceIn(96, w - 16)
    }

    /**
     * @param logo bitmap B/N del vector oficial (opcional en unit tests JVM).
     */
    fun render(widthDots: Int, content: Content, logo: Bitmap? = null): Bitmap {
        val w = widthDots.coerceIn(192, 832)
        // Márgenes laterales seguros 80 mm (~3–4 mm) para no recortar importes ICOD.
        val edge = max(20, (w * 0.038f).roundToInt())
        val contentWidth = (w - 2 * edge).toFloat()

        // Pedido destacado; TOTAL el mayor. Marca solo en el logo.
        val brandPaint = paint(Typeface.BOLD, sizeFor(w, 0.065f, 20f, 32f))
        val pharmacyPaint = paint(Typeface.NORMAL, sizeFor(w, 0.050f, 16f, 26f))
        val headlinePaint = paint(Typeface.BOLD, sizeFor(w, 0.095f, 30f, 46f))
        val productPaint = paint(Typeface.NORMAL, sizeFor(w, 0.050f, 16f, 24f))
        val detailPaint = paint(Typeface.NORMAL, sizeFor(w, 0.040f, 13f, 19f))
        val totalPaint = paint(Typeface.BOLD, sizeFor(w, 0.12f, 36f, 58f))
        val smallPaint = paint(Typeface.NORMAL, sizeFor(w, 0.045f, 15f, 22f))
        val sloganPaint = paint(Typeface.NORMAL, sizeFor(w, 0.042f, 14f, 22f))
        val rulePaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = Color.BLACK
            strokeWidth = max(3f, w / 120f)
            style = Paint.Style.STROKE
        }

        val gap = (headlinePaint.textSize * 0.55f).roundToInt().coerceAtLeast(10)
        val logoSize = if (logo != null && !logo.isRecycled) logoTargetSize(w) else 0
        val logoTopPad = if (logoSize > 0) gap else 0
        val logoBottomPad = if (logoSize > 0) (gap * 0.6f).roundToInt().coerceAtLeast(8) else 0
        val drawBrand = content.brand.isNotBlank()

        val qrMatrix = KioskTicketQr.encodeMatrix(content.qrPayload)
        val qrSize = if (qrMatrix != null) {
            KioskTicketQr.bitmapSize(
                qrMatrix.width,
                KioskTicketQr.targetSize(w, contentWidth.toInt()),
            )
        } else {
            0
        }

        fun h(paint: Paint) = lineHeight(paint)

        val rowWidth = contentWidth
        fun itemHeight(item: ItemLine): Int {
            val leftLines = wrapText(item.left, productPaint, rowWidth * 0.62f).size.coerceAtLeast(1)
            var rowH = h(productPaint) * leftLines + 2
            if (needsSecondLine(item, productPaint, rowWidth) && leftLines == 1) {
                rowH += h(productPaint)
            }
            if (!item.detail.isNullOrBlank()) rowH += h(detailPaint)
            return rowH
        }

        var measured = edge
        measured += logoTopPad
        measured += logoSize
        measured += logoBottomPad
        if (drawBrand) {
            measured += h(brandPaint)
            measured += gap / 3
        }
        measured += h(pharmacyPaint)
        measured += gap / 3
        measured += h(headlinePaint)
        measured += gap
        measured += 3 // rule
        measured += gap
        for (item in content.items) measured += itemHeight(item)
        if (content.items.isNotEmpty()) {
            measured += gap
            measured += 3
            measured += gap
        }
        measured += h(totalPaint)
        if (content.paymentLine != null) {
            measured += gap / 2
            measured += h(smallPaint)
        }
        if (content.footerLines.isNotEmpty()) {
            measured += gap / 2
            measured += h(smallPaint) * content.footerLines.size
        }
        if (qrMatrix != null) {
            measured += gap
            measured += qrSize
            measured += gap / 2
            measured += h(smallPaint) * wrapText(content.qrCaption, smallPaint, contentWidth).size.coerceAtLeast(1)
        }
        if (content.slogan.isNotBlank()) {
            measured += gap
            measured += h(sloganPaint) * wrapText(content.slogan, sloganPaint, contentWidth).size.coerceAtLeast(1)
        }
        measured += gap
        measured += edge

        val bitmap = Bitmap.createBitmap(w, measured.coerceAtLeast(1), Bitmap.Config.ARGB_8888)
        val canvas = Canvas(bitmap)
        canvas.drawColor(Color.WHITE)

        val x0 = edge.toFloat()
        val x1 = (w - edge).toFloat()

        var y = edge.toFloat()
        if (logoSize > 0 && logo != null && !logo.isRecycled) {
            y += logoTopPad.toFloat()
            y = drawCenteredLogo(canvas, logo, w, y, logoSize)
            y += logoBottomPad.toFloat()
        } else {
            y += gap.toFloat()
        }

        if (drawBrand) {
            y = drawCentered(canvas, content.brand, w, y, brandPaint)
            y += gap / 3f
        }
        y = drawCentered(canvas, content.pharmacyName, w, y, pharmacyPaint)
        y += gap / 3f
        y = drawCentered(canvas, content.headline, w, y, headlinePaint)
        y += gap.toFloat()

        canvas.drawLine(x0, y, x1, y, rulePaint)
        y += gap.toFloat()

        for (item in content.items) {
            y = drawProductRow(canvas, item, x0, x1, y, productPaint, detailPaint)
        }

        if (content.items.isNotEmpty()) {
            y += gap.toFloat()
            canvas.drawLine(x0, y, x1, y, rulePaint)
            y += gap.toFloat()
        }

        y = drawCentered(canvas, content.totalLabel, w, y, totalPaint)

        content.paymentLine?.let { line ->
            y += gap / 2f
            y = drawCentered(canvas, line, w, y, smallPaint)
        }

        if (content.footerLines.isNotEmpty()) {
            y += gap / 2f
            for (footer in content.footerLines) {
                y = drawCentered(canvas, footer, w, y, smallPaint)
            }
        }

        if (qrMatrix != null) {
            y += gap.toFloat()
            val qrBitmap = KioskTicketQr.toBitmap(
                qrMatrix,
                KioskTicketQr.targetSize(w, contentWidth.toInt()),
            )
            val qx = ((w - qrBitmap.width) / 2f).coerceAtLeast(0f)
            canvas.drawBitmap(qrBitmap, qx, y, null)
            y += qrBitmap.height.toFloat()
            if (!qrBitmap.isRecycled) qrBitmap.recycle()
            y += gap / 2f
            y = drawCenteredWrapped(canvas, content.qrCaption, w, y, smallPaint, contentWidth)
        }

        if (content.slogan.isNotBlank()) {
            y += gap.toFloat()
            drawCenteredWrapped(canvas, content.slogan, w, y, sloganPaint, contentWidth)
        }

        return bitmap
    }

    private fun drawCenteredLogo(
        canvas: Canvas,
        logo: Bitmap,
        width: Int,
        top: Float,
        size: Int,
    ): Float {
        val left = ((width - size) / 2f).coerceAtLeast(0f)
        val dst = RectF(left, top, left + size, top + size)
        val src = Rect(0, 0, logo.width, logo.height)
        val paint = Paint(Paint.ANTI_ALIAS_FLAG or Paint.FILTER_BITMAP_FLAG)
        canvas.drawBitmap(logo, src, dst, paint)
        return top + size
    }

    private fun sizeFor(widthDots: Int, ratio: Float, min: Float, max: Float): Float {
        return (widthDots * ratio).coerceIn(min, max)
    }

    private fun paint(style: Int, size: Float): Paint {
        return Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = Color.BLACK
            textSize = size
            typeface = Typeface.create(Typeface.SANS_SERIF, style)
            isFakeBoldText = style == Typeface.BOLD
            textAlign = Paint.Align.LEFT
        }
    }

    private fun lineHeight(paint: Paint): Int {
        val fm = paint.fontMetrics
        return (fm.descent - fm.ascent + fm.leading).roundToInt()
            .coerceAtLeast(paint.textSize.roundToInt() + 4)
    }

    private fun drawCentered(
        canvas: Canvas,
        text: String,
        width: Int,
        top: Float,
        paint: Paint,
    ): Float {
        val maxWidth = (width - 2 * max(20, (width * 0.038f).roundToInt())).toFloat()
        val baseHeight = lineHeight(paint)
        val fit = Paint(paint)
        val minSize = max(10f, paint.textSize * 0.55f)
        while (fit.measureText(text) > maxWidth && fit.textSize > minSize) {
            fit.textSize = fit.textSize - 1f
        }
        val fm = fit.fontMetrics
        val baseline = top - fm.ascent
        val textWidth = fit.measureText(text)
        val x = ((width - textWidth) / 2f).coerceAtLeast(0f)
        canvas.drawText(text, x, baseline, fit)
        return top + baseHeight
    }

    private fun drawCenteredWrapped(
        canvas: Canvas,
        text: String,
        width: Int,
        top: Float,
        paint: Paint,
        maxWidth: Float,
    ): Float {
        var y = top
        for (line in wrapText(text, paint, maxWidth)) {
            y = drawCentered(canvas, line, width, y, paint)
        }
        return y
    }

    /** Importes largos («Pendiente de valoración») pasan a una segunda línea alineada a la derecha. */
    private fun needsSecondLine(item: ItemLine, paint: Paint, rowWidth: Float): Boolean {
        val rightW = paint.measureText(item.right)
        return rightW > rowWidth * 0.40f
    }

    private fun drawProductRow(
        canvas: Canvas,
        item: ItemLine,
        x0: Float,
        x1: Float,
        y: Float,
        paint: Paint,
        detailPaint: Paint,
    ): Float {
        val fm = paint.fontMetrics
        val rowWidth = x1 - x0
        val rightW = paint.measureText(item.right)
        val twoLinesPrice = needsSecondLine(item, paint, rowWidth)
        val maxLeft = if (twoLinesPrice) {
            rowWidth
        } else {
            (rowWidth - rightW - 12f).coerceAtLeast(40f)
        }
        val leftLines = wrapText(item.left, paint, maxLeft)
        var cursor = y
        leftLines.forEachIndexed { index, line ->
            canvas.drawText(line, x0, cursor - fm.ascent, paint)
            if (!twoLinesPrice && index == 0) {
                canvas.drawText(item.right, x1 - rightW, cursor - fm.ascent, paint)
            }
            cursor += lineHeight(paint)
        }
        if (twoLinesPrice) {
            canvas.drawText(item.right, x1 - rightW, cursor - fm.ascent, paint)
            cursor += lineHeight(paint)
        }
        if (!item.detail.isNullOrBlank()) {
            val dfm = detailPaint.fontMetrics
            canvas.drawText(item.detail, x0, cursor - dfm.ascent, detailPaint)
            cursor += lineHeight(detailPaint)
        }
        return cursor + 2f
    }

    /** Parte el texto en varias líneas por palabras; no trunca con «…» si cabe en 4 líneas. */
    private fun wrapText(text: String, paint: Paint, maxWidth: Float): List<String> {
        if (text.isEmpty()) return listOf("")
        if (paint.measureText(text) <= maxWidth) return listOf(text)
        val words = text.split(' ')
        val lines = ArrayList<String>()
        var current = StringBuilder()
        for (word in words) {
            val candidate = if (current.isEmpty()) word else "${current} $word"
            if (paint.measureText(candidate) <= maxWidth) {
                current = StringBuilder(candidate)
            } else {
                if (current.isNotEmpty()) lines.add(current.toString())
                if (paint.measureText(word) <= maxWidth) {
                    current = StringBuilder(word)
                } else {
                    // Palabra más larga que el ancho: parte por caracteres.
                    var chunk = ""
                    for (ch in word) {
                        val next = chunk + ch
                        if (paint.measureText(next) <= maxWidth) {
                            chunk = next
                        } else {
                            if (chunk.isNotEmpty()) lines.add(chunk)
                            chunk = ch.toString()
                        }
                    }
                    current = StringBuilder(chunk)
                }
            }
            if (lines.size >= 4) break
        }
        if (current.isNotEmpty() && lines.size < 4) lines.add(current.toString())
        if (lines.isEmpty()) lines.add(ellipsize(text, paint, maxWidth))
        return lines
    }

    private fun ellipsize(text: String, paint: Paint, maxWidth: Float): String {
        if (paint.measureText(text) <= maxWidth) return text
        var end = text.length
        while (end > 1) {
            end--
            val candidate = text.take(end) + "…"
            if (paint.measureText(candidate) <= maxWidth) return candidate
        }
        return "…"
    }
}
