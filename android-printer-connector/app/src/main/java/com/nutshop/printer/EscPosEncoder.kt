package com.nutshop.printer

object EscPosEncoder {
    // ESC/POS command bytes
    private val INIT            = byteArrayOf(0x1B, 0x40)
    private val ALIGN_LEFT      = byteArrayOf(0x1B, 0x61, 0x00)
    private val ALIGN_CENTER    = byteArrayOf(0x1B, 0x61, 0x01)
    private val ALIGN_RIGHT     = byteArrayOf(0x1B, 0x61, 0x02)
    private val BOLD_ON         = byteArrayOf(0x1B, 0x45, 0x01)
    private val BOLD_OFF        = byteArrayOf(0x1B, 0x45, 0x00)
    private val DOUBLE_WIDTH_ON = byteArrayOf(0x1D, 0x21, 0x10)
    private val DOUBLE_WIDTH_OFF= byteArrayOf(0x1D, 0x21, 0x00)
    private val FEED_LINE       = byteArrayOf(0x0A)
    private val FEED_3_LINES    = byteArrayOf(0x1B, 0x64, 0x03)
    private val CUT_PARTIAL     = byteArrayOf(0x1D, 0x56, 0x41, 0x05)

    enum class Alignment { LEFT, CENTER, RIGHT }

    data class PrintLine(
        val text: String,
        val alignment: Alignment = Alignment.LEFT,
        val bold: Boolean = false,
        val doubleWidth: Boolean = false,
        val rightText: String? = null   // for two-column layout
    )

    fun separator(chars: Int = 48) = PrintLine("-".repeat(chars))
    fun blank() = PrintLine("")

    /**
     * Encode a list of PrintLines to raw ESC/POS bytes.
     * paperWidthMm: 58 → 32 chars/line, 80 → 48 chars/line
     */
    fun encode(lines: List<PrintLine>, paperWidthMm: Int = 80): ByteArray {
        val lineChars = if (paperWidthMm <= 58) 32 else 48
        val result = mutableListOf<Byte>()

        result += INIT

        for (line in lines) {
            when (line.alignment) {
                Alignment.CENTER -> result += ALIGN_CENTER
                Alignment.RIGHT  -> result += ALIGN_RIGHT
                Alignment.LEFT   -> result += ALIGN_LEFT
            }
            if (line.bold)        result += BOLD_ON
            if (line.doubleWidth) result += DOUBLE_WIDTH_ON

            val text = when {
                line.rightText != null -> {
                    // Two-column: pad left side, right-align the right column
                    val rightLen = line.rightText.length
                    val leftMax  = lineChars - rightLen
                    line.text.take(leftMax).padEnd(leftMax) + line.rightText
                }
                else -> line.text.take(lineChars)
            }

            result += text.toByteArray(Charsets.ISO_8859_1)
            result += FEED_LINE

            if (line.bold)        result += BOLD_OFF
            if (line.doubleWidth) result += DOUBLE_WIDTH_OFF
        }

        result += FEED_3_LINES
        result += CUT_PARTIAL

        return result.toByteArray()
    }

    // Convenience: build a receipt from a structured ReceiptData object
    fun buildReceipt(receipt: ReceiptData, paperWidthMm: Int = 80): ByteArray {
        val chars = if (paperWidthMm <= 58) 32 else 48
        val lines = mutableListOf<PrintLine>()

        // Header
        if (receipt.shopName.isNotBlank()) {
            lines += PrintLine(receipt.shopName, Alignment.CENTER, bold = true)
        }
        if (receipt.shopSubtitle.isNotBlank()) {
            lines += PrintLine(receipt.shopSubtitle, Alignment.CENTER)
        }
        if (receipt.shopAddress.isNotBlank()) {
            lines += PrintLine(receipt.shopAddress, Alignment.CENTER)
        }
        if (receipt.shopPhone.isNotBlank()) {
            lines += PrintLine(receipt.shopPhone, Alignment.CENTER)
        }
        lines += separator(chars)
        if (receipt.isDuplicate) {
            lines += PrintLine("*** DUPLICATE COPY ***", Alignment.CENTER, bold = true)
        }
        lines += PrintLine("Bill No: ${receipt.billNumber}")
        lines += PrintLine("Date: ${receipt.dateTime}")
        lines += PrintLine("Cashier: ${receipt.cashierName}")
        if (receipt.customerName.isNotBlank()) {
            lines += PrintLine("Customer: ${receipt.customerName}")
        }
        lines += separator(chars)

        // Items
        for (item in receipt.items) {
            lines += PrintLine(item.productName, bold = true)
            val weightRate = "${item.weightDisplay} x Rs.${item.pricePerKg}/kg"
            val amount = "Rs.${item.lineTotal}"
            lines += PrintLine(weightRate, rightText = amount)
        }

        lines += separator(chars)

        // Totals
        lines += PrintLine("Total Weight:", rightText = receipt.totalWeight)
        if (receipt.roundingAdj != null && receipt.roundingAdj != "Rs.0") {
            lines += PrintLine("Rounding:", rightText = receipt.roundingAdj)
        }
        lines += PrintLine("GRAND TOTAL", Alignment.LEFT, bold = true,
            rightText = receipt.grandTotal)
        lines += PrintLine("Payment: ${receipt.paymentMethod.uppercase()}")
        if (receipt.amountReceived != null) {
            lines += PrintLine("Received:", rightText = receipt.amountReceived)
            lines += PrintLine("Change:", rightText = receipt.change ?: "Rs.0")
        }
        if (receipt.upiRef != null) {
            lines += PrintLine("UPI Ref: ${receipt.upiRef}")
        }
        if (receipt.isCredit) {
            lines += PrintLine("CREDIT - Outstanding: ${receipt.outstanding}")
        }

        lines += separator(chars)
        if (receipt.footer.isNotBlank()) {
            lines += PrintLine(receipt.footer, Alignment.CENTER)
        }

        return encode(lines, paperWidthMm)
    }

    private operator fun MutableList<Byte>.plusAssign(arr: ByteArray) {
        addAll(arr.toList())
    }
    private operator fun MutableList<Byte>.plusAssign(byte: Byte) {
        add(byte)
    }
}

data class ReceiptData(
    val shopName: String = "NutShop",
    val shopSubtitle: String = "Nuts & Dry Fruits",
    val shopAddress: String = "",
    val shopPhone: String = "",
    val billNumber: String,
    val dateTime: String,
    val cashierName: String,
    val customerName: String = "",
    val items: List<ReceiptItem>,
    val totalWeight: String,
    val roundingAdj: String? = null,
    val grandTotal: String,
    val paymentMethod: String,
    val amountReceived: String? = null,
    val change: String? = null,
    val upiRef: String? = null,
    val isCredit: Boolean = false,
    val outstanding: String = "",
    val isDuplicate: Boolean = false,
    val footer: String = "Thank You! Visit Again"
)

data class ReceiptItem(
    val productName: String,
    val weightDisplay: String,
    val pricePerKg: String,
    val lineTotal: String
)
