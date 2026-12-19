# Printer Setup Guide — NutShop POS

## Supported Printer Types

| Transport | Platform | Printer Type |
|---|---|---|
| Android Native (Recommended) | Android tablet | Bluetooth Classic (SPP/RFCOMM) |
| Web Bluetooth | Chrome on Android/Desktop | BLE-compatible printers only |
| Browser Print | Any desktop | USB/network via OS print dialog |
| Mock | Development/testing | No hardware required |

## Recommended Setup: Android Tablet + Bluetooth Classic Printer

Most retail 58mm/80mm thermal printers (Xprinter, GOOJPRT, POS-5890K, etc.)
use Bluetooth Classic (SPP). These **cannot** be accessed from a web browser directly.
The Android native connector app bridges this gap.

### Step 1 — Build the Android App

Requirements: Android Studio, Android SDK 34, JDK 17

```bash
cd android-printer-connector

# Set your SDK path
cp local.properties.example local.properties
nano local.properties   # Set sdk.dir=...

# Edit the POS URL (WebViewActivity.kt line with POS_URL)
# Replace: const val POS_URL = "https://your-nutshop-pos.workers.dev"
# With your actual deployed URL

# Build debug APK
./gradlew assembleDebug

# Install on tablet
adb install app/build/outputs/apk/debug/app-debug.apk
```

### Step 2 — Pair the Printer

1. On the Android tablet: Settings → Bluetooth → Pair new device
2. Power on the thermal printer (most show up as "Printer", "XP-58", etc.)
3. Pair the device (no PIN usually required, or use 0000/1234)

### Step 3 — Connect via POS Settings

1. Open NutShop POS on the tablet
2. Go to Settings → Printer
3. Tap "Scan for Printers" — lists paired Bluetooth devices
4. Select your printer → "Connect"
5. Status should show "Connected"
6. Tap "Test Print" to verify

### Step 4 — Configure Paper Width

In Settings → Printer → Paper Width:
- Select 58mm (32 chars/line) or 80mm (48 chars/line)

The app automatically formats receipts for the selected width.

---

## Laptop Setup (Browser Print Fallback)

For laptops or desktops without Android:

### USB Printer via OS
1. Install the printer driver from the manufacturer
2. The printer appears in the OS print queue
3. In Settings → Printer → Transport: select "Browser Print"
4. When printing, the OS print dialog opens
5. Select the thermal printer and print

### Web Bluetooth (BLE printers only)
Only for printers that support BLE GATT (not all thermal printers do).

1. Use Chrome on Android or Chrome on desktop with an adapter
2. Settings → Printer → Transport: select "Web Bluetooth"
3. Click "Connect" — Chrome shows a device picker
4. Select your printer

---

## Receipt Configuration

Configure in Settings → Printer:

| Setting | Description |
|---|---|
| Shop Name | Printed at top of receipt (centered, bold) |
| Shop Address | Below shop name |
| Shop Phone | Below address |
| Receipt Footer | Printed at bottom ("Thank You! Visit Again") |
| Paper Width | 58mm or 80mm |
| Print on Checkout | Auto-print when paying, or manual |

---

## Receipt Format

### 80mm (48 chars)
```
                NutShop POS
           Nuts & Dry Fruits
         123 Main St, +91 99999 99999
------------------------------------------------
Bill No: POS01-20261205-001
Date: 05/12/2026  06:45 PM
Cashier: Admin
------------------------------------------------
Almonds
150g x Rs.1100/kg              Rs.170
Cashews
250g x Rs.980/kg               Rs.250
------------------------------------------------
Total Weight:                  400g
GRAND TOTAL                    Rs.420
Payment: CASH
Received:                      Rs.500
Change:                         Rs.80
------------------------------------------------
              Thank You! Visit Again
```

### 58mm (32 chars)
```
          NutShop POS
       Nuts & Dry Fruits
--------------------------------
Bill No: POS01-20261205-001
Date: 05/12/2026 06:45 PM
--------------------------------
Almonds
150g x Rs.1100/kg  Rs.170
Cashews
250g x Rs.980/kg   Rs.250
--------------------------------
Total Weight:       400g
GRAND TOTAL        Rs.420
Payment: CASH
Received:          Rs.500
Change:             Rs.80
--------------------------------
     Thank You! Visit Again
```

---

## Troubleshooting

| Issue | Solution |
|---|---|
| "Not connected" | Go to Settings → Printer → Reconnect |
| Printer not in list | Re-pair in Android Bluetooth settings |
| Garbled text | Check paper width matches printer (58mm vs 80mm) |
| Partial print | Check paper is loaded correctly, no paper jam |
| "printBase64 returned false" | Printer disconnected mid-print — retry |
| Print succeeds but no paper | Printer may be out of paper |

## Important: Sale is Saved Before Printing

If the printer fails or is disconnected, the **sale is already saved** to both
IndexedDB (locally) and Supabase (if online). The cashier can:
1. Note the bill number from the success screen
2. Reconnect the printer in Settings
3. Go to Order History → find the bill → Reprint

Printer failure never causes a sale to be lost or duplicated.
