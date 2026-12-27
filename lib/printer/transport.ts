/**
 * Printer transport abstraction for thermal receipt printing.
 * Implementations: Mock, BrowserPrint, WebBluetooth.
 * Android native transport is handled by the android-printer-connector app.
 */

export type PrinterStatus = "disconnected" | "connecting" | "connected" | "error";

export interface PrinterTransport {
  readonly name: string;
  connect(): Promise<void>;
  disconnect(): Promise<void>;
  print(data: Uint8Array): Promise<void>;
  getStatus(): PrinterStatus;
}

// ============================================================
// Mock Transport (for testing)
// ============================================================
export class MockPrinterTransport implements PrinterTransport {
  readonly name = "Mock Printer";
  private status: PrinterStatus = "disconnected";
  private printLog: Uint8Array[] = [];

  async connect(): Promise<void> {
    this.status = "connected";
    console.log("[MockPrinter] Connected");
  }

  async disconnect(): Promise<void> {
    this.status = "disconnected";
    console.log("[MockPrinter] Disconnected");
  }

  async print(data: Uint8Array): Promise<void> {
    if (this.status !== "connected") throw new Error("Printer not connected");
    this.printLog.push(data);
    console.log("[MockPrinter] Printed", data.length, "bytes");
  }

  getStatus(): PrinterStatus {
    return this.status;
  }

  getPrintLog(): Uint8Array[] {
    return this.printLog;
  }

  clearLog() {
    this.printLog = [];
  }
}

// ============================================================
// Browser Print Transport (uses window.print)
// ============================================================
export class BrowserPrintTransport implements PrinterTransport {
  readonly name = "Browser Print";
  private status: PrinterStatus = "connected"; // Always "connected" for browser print

  async connect(): Promise<void> {
    this.status = "connected";
  }

  async disconnect(): Promise<void> {
    this.status = "disconnected";
  }

  async print(data: Uint8Array): Promise<void> {
    // Convert ESC/POS bytes to HTML for browser printing
    const text = new TextDecoder("utf-8", { fatal: false }).decode(data);
    const lines = text.split("\n").map((l) => l.trim()).filter(Boolean);

    const html = `
      <html>
      <head>
        <style>
          body { font-family: monospace; font-size: 12px; white-space: pre; }
          @media print { body { margin: 0; padding: 5mm; } }
        </style>
      </head>
      <body>${lines.join("\n")}</body>
      </html>
    `;

    const win = window.open("", "_blank", "width=400,height=600");
    if (!win) throw new Error("Could not open print window");
    win.document.write(html);
    win.document.close();
    win.print();
    win.close();
  }

  getStatus(): PrinterStatus {
    return this.status;
  }
}

// ============================================================
// Web Bluetooth Transport (BLE GATT)
// ============================================================
export class WebBluetoothTransport implements PrinterTransport {
  readonly name = "Web Bluetooth (BLE)";
  private device: BluetoothDevice | null = null;
  private characteristic: BluetoothRemoteGATTCharacteristic | null = null;
  private status: PrinterStatus = "disconnected";

  // Common BLE printer service UUIDs
  private static PRINT_SERVICE_UUID = "000018f0-0000-1000-8000-00805f9b34fb";
  private static PRINT_CHAR_UUID = "00002af1-0000-1000-8000-00805f9b34fb";

  async connect(): Promise<void> {
    if (!navigator.bluetooth) {
      throw new Error("Web Bluetooth not supported in this browser");
    }

    this.status = "connecting";
    try {
      this.device = await navigator.bluetooth.requestDevice({
        acceptAllDevices: true,
        optionalServices: [WebBluetoothTransport.PRINT_SERVICE_UUID],
      });

      if (!this.device.gatt) throw new Error("Device does not support GATT");

      const server = await this.device.gatt.connect();
      const service = await server.getPrimaryService(WebBluetoothTransport.PRINT_SERVICE_UUID);
      this.characteristic = await service.getCharacteristic(WebBluetoothTransport.PRINT_CHAR_UUID);
      this.status = "connected";
    } catch (err) {
      this.status = "error";
      throw err;
    }
  }

  async disconnect(): Promise<void> {
    this.device?.gatt?.disconnect();
    this.device = null;
    this.characteristic = null;
    this.status = "disconnected";
  }

  async print(data: Uint8Array): Promise<void> {
    if (!this.characteristic) throw new Error("Not connected to printer");

    // Write in 20-byte chunks (BLE MTU limit)
    const CHUNK_SIZE = 20;
    for (let i = 0; i < data.length; i += CHUNK_SIZE) {
      const chunk = data.slice(i, i + CHUNK_SIZE);
      await this.characteristic.writeValue(chunk);
      await new Promise((r) => setTimeout(r, 50)); // Small delay between chunks
    }
  }

  getStatus(): PrinterStatus {
    return this.status;
  }
}

// ============================================================
// Printer manager — singleton with auto-detect
// ============================================================
let _activePrinter: PrinterTransport | null = null;

export function getPrinterTransport(): PrinterTransport {
  if (!_activePrinter) {
    // Default to mock in test environments, browser print otherwise
    if (typeof window === "undefined" || process.env.NODE_ENV === "test") {
      _activePrinter = new MockPrinterTransport();
    } else {
      _activePrinter = new BrowserPrintTransport();
    }
  }
  return _activePrinter;
}

export function setPrinterTransport(transport: PrinterTransport) {
  _activePrinter = transport;
}

/**
 * Returns true ONLY when an actual hardware Bluetooth / Android bridge printer
 * is connected (false when using default BrowserPrint fallback or disconnected).
 */
export function isHardwarePrinterConnected(): boolean {
  if (!_activePrinter) return false;
  if (_activePrinter instanceof BrowserPrintTransport) return false;
  return _activePrinter.getStatus() === "connected";
}

// ============================================================
// Android Native Bridge Transport
// Communicates with the native Kotlin PrinterBridge via
// window.NutShopPrinter injected by WebViewActivity.
// ============================================================
export class AndroidBridgeTransport implements PrinterTransport {
  readonly name = "Android Bluetooth (Native)";
  private bridge: {
    listPairedPrinters(): string;
    connect(address: string): boolean;
    printBase64(base64: string): boolean;
    getStatus(): string;
    disconnect(): void;
    reconnect(): boolean;
    getConnectedAddress(): string;
  } | null = null;

  constructor() {
    if (typeof window !== "undefined") {
      this.bridge = (window as unknown as Record<string, unknown>).NutShopPrinter as typeof this.bridge ?? null;
    }
  }

  static isAvailable(): boolean {
    return typeof window !== "undefined" &&
      !!(window as unknown as Record<string, unknown>).NutShopPrinter;
  }

  async connect(): Promise<void> {
    if (!this.bridge) throw new Error("Android bridge not available");
    // The bridge becomes available once a printer is selected via connectToPrinter()
  }

  async disconnect(): Promise<void> {
    this.bridge?.disconnect();
  }

  async print(data: Uint8Array): Promise<void> {
    if (!this.bridge) throw new Error("Android bridge not available");
    const b64 = btoa(String.fromCharCode(...data));
    const ok = this.bridge.printBase64(b64);
    if (!ok) throw new Error("Android bridge printBase64 returned false");
  }

  getStatus(): PrinterStatus {
    const s = this.bridge?.getStatus() ?? "disconnected";
    if (s === "connected" || s === "printing") return "connected";
    if (s === "connecting") return "connecting";
    if (s === "error") return "error";
    return "disconnected";
  }

  listPairedPrinters(): Array<{ name: string; address: string }> {
    if (!this.bridge) return [];
    try { return JSON.parse(this.bridge.listPairedPrinters()); }
    catch { return []; }
  }

  connectToPrinter(address: string): boolean {
    return this.bridge?.connect(address) ?? false;
  }

  reconnect(): boolean {
    return this.bridge?.reconnect() ?? false;
  }

  getConnectedAddress(): string {
    return this.bridge?.getConnectedAddress() ?? "";
  }
}

/**
 * Returns the best available PrinterTransport for the current environment.
 * Priority: Android native bridge → Web Bluetooth BLE → Browser print fallback
 */
export function getDefaultTransport(): PrinterTransport {
  if (AndroidBridgeTransport.isAvailable()) {
    return new AndroidBridgeTransport();
  }
  if (typeof window !== "undefined" && navigator.bluetooth) {
    return new WebBluetoothTransport();
  }
  return new BrowserPrintTransport();
}
