package com.nutshop.printer

import android.util.Base64
import android.webkit.JavascriptInterface
import org.json.JSONArray
import org.json.JSONObject

/**
 * JavaScript bridge injected as window.NutShopPrinter in the WebView.
 * The web POS communicates with the Android Bluetooth printer through this interface.
 *
 * Security: only injected in WebViewActivity which restricts navigation to the
 * configured POS origin. The bridge is never exposed to arbitrary websites.
 */
class PrinterBridge(private val service: BluetoothPrinterService) {

    /** Returns JSON array of paired Bluetooth devices: [{name, address}, ...] */
    @JavascriptInterface
    fun listPairedPrinters(): String {
        return try {
            val arr = JSONArray()
            service.getPairedPrinters().forEach { printer ->
                val obj = JSONObject()
                obj.put("name", printer["name"] ?: "Unknown")
                obj.put("address", printer["address"] ?: "")
                arr.put(obj)
            }
            arr.toString()
        } catch (e: Exception) {
            "[]"
        }
    }

    /** Connect to printer by MAC address. Returns true on success. */
    @JavascriptInterface
    fun connect(address: String): Boolean {
        return try {
            service.connect(address)
            true
        } catch (e: Exception) {
            false
        }
    }

    /**
     * Print raw ESC/POS bytes encoded as base64.
     * The web app generates receipt bytes using lib/printer/receipt.ts and
     * encodes them: btoa(String.fromCharCode(...escPosBytes))
     */
    @JavascriptInterface
    fun printBase64(base64Data: String): Boolean {
        return try {
            val bytes = Base64.decode(base64Data, Base64.DEFAULT)
            service.printBytes(bytes)
            true
        } catch (e: Exception) {
            false
        }
    }

    /** Returns current printer status: "disconnected"|"connecting"|"connected"|"printing"|"error" */
    @JavascriptInterface
    fun getStatus(): String {
        return service.status.name.lowercase()
    }

    /** Disconnect from current printer. */
    @JavascriptInterface
    fun disconnect() {
        service.disconnect()
    }

    /** Attempt to reconnect to the last connected printer. Returns true if reconnected. */
    @JavascriptInterface
    fun reconnect(): Boolean {
        return try {
            service.reconnect()
            service.isConnected()
        } catch (e: Exception) {
            false
        }
    }

    /** Returns the MAC address of the currently connected printer, or empty string. */
    @JavascriptInterface
    fun getConnectedAddress(): String {
        return service.getConnectedAddress() ?: ""
    }
}
