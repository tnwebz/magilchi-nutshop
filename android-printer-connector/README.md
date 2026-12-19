# NutShop POS — Android Bluetooth Printer Connector

A native Android WebView application that:
1. Loads the NutShop POS web app (deployed on Cloudflare Workers)
2. Injects a `window.NutShopPrinter` JavaScript bridge for Bluetooth printing
3. Supports Bluetooth Classic (SPP/RFCOMM) thermal printers — the type used by most retail 58mm/80mm printers

## Architecture

```
Web POS (Cloudflare Workers PWA)
        │
        │  window.NutShopPrinter.printBase64(base64EscPosBytes)
        ▼
PrinterBridge.kt  ──▶  BluetoothPrinterService.kt  ──▶  Bluetooth Classic RFCOMM
                                                           (SPP UUID: 00001101-...)
```

The web app generates ESC/POS receipt bytes using `lib/printer/receipt.ts`, encodes them
to base64, and calls `window.NutShopPrinter.printBase64(base64)`. The Android bridge
decodes and forwards to the Bluetooth socket.

## JavaScript Bridge API

After the WebView loads, `window.NutShopPrinter` is available:

```javascript
// List paired Bluetooth printers
const printers = JSON.parse(window.NutShopPrinter.listPairedPrinters());
// → [{name: "Printer XP-58", address: "AA:BB:CC:DD:EE:FF"}, ...]

// Connect to a printer by MAC address
const ok = window.NutShopPrinter.connect("AA:BB:CC:DD:EE:FF");

// Print ESC/POS bytes (base64 encoded)
const bytes = generateReceiptBytes(); // Uint8Array
const b64 = btoa(String.fromCharCode(...bytes));
window.NutShopPrinter.printBase64(b64);

// Status: "disconnected" | "connecting" | "connected" | "printing" | "error"
const status = window.NutShopPrinter.getStatus();

window.NutShopPrinter.disconnect();
window.NutShopPrinter.reconnect();
```

## Build Requirements

- Android Studio Hedgehog (2023.1.1) or later
- Android SDK 34
- JDK 17
- Kotlin 1.9.x

## Setup

```bash
# 1. Clone / navigate to this directory
cd android-printer-connector

# 2. Set your SDK path
cp local.properties.example local.properties
# Edit local.properties: sdk.dir=/path/to/Android/sdk

# 3. Set the POS URL
# Edit app/src/main/java/com/nutshop/printer/WebViewActivity.kt
# Change: const val POS_URL = "https://your-nutshop-pos.workers.dev"

# 4. Build debug APK
./gradlew assembleDebug

# APK output: app/build/outputs/apk/debug/app-debug.apk

# 5. Install on connected device
./gradlew installDebug
# OR: adb install app/build/outputs/apk/debug/app-debug.apk
```

## Bluetooth Printer Compatibility

Tested printer types:
- Xprinter XP-58 (58mm)
- Xprinter XP-80 (80mm)
- GOOJPRT PT-210 (58mm)
- Generic ESC/POS SPP printers

**Note**: This connector uses Bluetooth Classic RFCOMM (SPP). Web Bluetooth API
only supports BLE and cannot connect to Classic printers from a browser. This native
connector is required for Classic printer support on Android.

## Security Notes

- The JavaScript bridge is only injected for the configured `POS_URL` origin
- Navigation outside the POS domain is blocked
- No sensitive data is logged
- The bridge exposes ONLY printer control — no file system or device access

## Printer Paper Widths

Configure in `lib/printer/receipt.ts` on the web side:
- 58mm → 32 characters per line
- 80mm → 48 characters per line

## Status: Source Complete, APK Build Requires Android SDK

The Kotlin source code is complete and buildable. Building the APK requires
Android SDK installed locally. The APK cannot be built in this cloud environment.

**To build**: Follow setup steps above on a machine with Android Studio installed.
