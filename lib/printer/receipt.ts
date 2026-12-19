/**
 * ESC/POS receipt generator for 58mm and 80mm thermal printers.
 * Generates receipts for the NutShop retail POS.
 */

import { formatISTDateTime } from "@/lib/timezone/ist";

// ESC/POS commands
const ESC = 0x1b;
const GS = 0x1d;

const CMD = {
  INIT: [ESC, 0x40],
  ALIGN_LEFT: [ESC, 0x61, 0x00],
  ALIGN_CENTER: [ESC, 0x61, 0x01],
  ALIGN_RIGHT: [ESC, 0x61, 0x02],
  BOLD_ON: [ESC, 0x45, 0x01],
  BOLD_OFF: [ESC, 0x45, 0x00],
  DOUBLE_HEIGHT_ON: [ESC, 0x21, 0x10],
  DOUBLE_HEIGHT_OFF: [ESC, 0x21, 0x00],
  LF: [0x0a],
  CUT: [GS, 0x56, 0x00],
  FEED_AND_CUT: [GS, 0x56, 0x41, 0x05],
};

function bytes(...arrays: number[][]): Uint8Array {
  const all = arrays.flat();
  return new Uint8Array(all);
}

function textBytes(str: string): number[] {
  // Use latin-1 encoding (safe for all thermal printers)
  // Replace ₹ with Rs. for printer compatibility
  const safe = str.replace(/₹/g, "Rs.");
  return Array.from(safe).map((c) => c.charCodeAt(0) & 0xff);
}

function line(text: string): number[] {
  return [...textBytes(text), ...CMD.LF];
}

function center(text: string, width: number): string {
  const len = text.length;
  if (len >= width) return text;
  const pad = Math.floor((width - len) / 2);
  return " ".repeat(pad) + text;
}

function padRight(text: string, width: number): string {
  return text.padEnd(width).slice(0, width);
}

function padLeft(text: string, width: number): string {
  return text.padStart(width).slice(-width);
}

function divider(width: number): string {
  return "-".repeat(width);
}

export interface ReceiptItem {
  productName: string;
  quantityGrams: number;
  pricePerKgPaise: number;
  finalAmountPaise: number;
}

export interface ReceiptData {
  shopName: string;
  shopAddress: string;
  shopPhone: string;
  billNumber: string;
  createdAt: Date;
  cashierName: string;
  items: ReceiptItem[];
  totalWeightGrams: number;
  subtotalPaise: number;
  roundingAdjPaise: number;
  grandTotalPaise: number;
  paymentMethod: "cash" | "upi" | "credit";
  amountReceivedPaise?: number;
  changePaise?: number;
  upiRef?: string;
  footer: string;
  isDuplicate?: boolean;
  paperWidth: "58mm" | "80mm";
}

function formatMoney(paise: number): string {
  const inr = paise / 100;
  return `Rs.${inr.toLocaleString("en-IN", { minimumFractionDigits: 0, maximumFractionDigits: 0 })}`;
}

function formatWeightG(grams: number): string {
  if (grams >= 1000) {
    const kg = grams / 1000;
    return `${Number.isInteger(kg) ? kg : kg.toFixed(2)}kg`;
  }
  return `${grams}g`;
}

export function generateReceipt(data: ReceiptData): Uint8Array {
  const W = data.paperWidth === "58mm" ? 32 : 48; // Characters per line
  const parts: number[] = [];

  function add(...segs: number[][]): void {
    segs.forEach((s) => parts.push(...s));
  }

  // Init
  add(CMD.INIT);

  // Duplicate header
  if (data.isDuplicate) {
    add(CMD.ALIGN_CENTER);
    add(CMD.BOLD_ON);
    add(line("*** DUPLICATE COPY ***"));
    add(CMD.BOLD_OFF);
    add(CMD.LF);
  }

  // Shop name
  add(CMD.ALIGN_CENTER, CMD.BOLD_ON, CMD.DOUBLE_HEIGHT_ON);
  add(line(center(data.shopName, W)));
  add(CMD.DOUBLE_HEIGHT_OFF, CMD.BOLD_OFF);

  if (data.shopAddress) {
    add(line(center(data.shopAddress, W)));
  }
  if (data.shopPhone) {
    add(line(center(data.shopPhone, W)));
  }

  add(CMD.LF);
  add(CMD.ALIGN_LEFT);
  add(line(divider(W)));

  // Bill info
  add(line(`Bill No: ${data.billNumber}`));
  add(line(`Date: ${formatISTDateTime(data.createdAt)}`));
  add(line(`Cashier: ${data.cashierName}`));
  add(line(divider(W)));

  // Items
  for (const item of data.items) {
    // Product name line
    add(CMD.BOLD_ON);
    add(line(item.productName));
    add(CMD.BOLD_OFF);

    // Weight x Rate = Amount
    const rateStr = `${formatWeightG(item.quantityGrams)} x ${formatMoney(item.pricePerKgPaise)}/kg`;
    const amtStr = formatMoney(item.finalAmountPaise);
    const spaceCount = W - rateStr.length - amtStr.length;
    const itemLine = rateStr + " ".repeat(Math.max(1, spaceCount)) + amtStr;
    add(line(itemLine));
  }

  add(line(divider(W)));

  // Total weight
  add(line(`Total Weight: ${formatWeightG(data.totalWeightGrams)}`));
  add(CMD.LF);

  // Grand total
  add(CMD.BOLD_ON);
  const totalLabel = "GRAND TOTAL";
  const totalValue = formatMoney(data.grandTotalPaise);
  const totalSpace = W - totalLabel.length - totalValue.length;
  add(line(totalLabel + " ".repeat(Math.max(1, totalSpace)) + totalValue));
  add(CMD.BOLD_OFF);

  // Payment info
  const methodStr = data.paymentMethod === "cash" ? "CASH" : data.paymentMethod === "upi" ? "UPI" : "CREDIT";
  add(line(`Payment: ${methodStr}`));

  if (data.paymentMethod === "cash" && data.amountReceivedPaise) {
    add(line(`Received: ${" ".repeat(Math.max(1, W - 9 - formatMoney(data.amountReceivedPaise).length))}${formatMoney(data.amountReceivedPaise)}`));
    add(line(`Change:   ${" ".repeat(Math.max(1, W - 9 - formatMoney(data.changePaise ?? 0).length))}${formatMoney(data.changePaise ?? 0)}`));
  }

  if (data.paymentMethod === "upi" && data.upiRef) {
    add(line(`UPI Ref: ${data.upiRef}`));
  }

  add(line(divider(W)));

  // Footer
  add(CMD.ALIGN_CENTER);
  add(CMD.LF);
  for (const fLine of data.footer.split("\n")) {
    add(line(center(fLine.trim(), W)));
  }

  add(CMD.LF, CMD.LF, CMD.LF);

  // Cut paper
  add(CMD.FEED_AND_CUT);

  return new Uint8Array(parts);
}

export function generatePackingSlip(data: ReceiptData): Uint8Array {
  const W = data.paperWidth === "58mm" ? 32 : 48;
  const parts: number[] = [];

  function add(...segs: number[][]): void {
    segs.forEach((s) => parts.push(...s));
  }

  add(CMD.INIT, CMD.ALIGN_CENTER);
  add(CMD.BOLD_ON);
  add(line(center("PACKING SLIP", W)));
  add(CMD.BOLD_OFF);
  add(line(center(data.shopName, W)));
  add(CMD.LF, CMD.ALIGN_LEFT);
  add(line(divider(W)));
  add(line(`Bill No: ${data.billNumber}`));
  add(line(`Date: ${formatISTDateTime(data.createdAt)}`));
  add(line(divider(W)));

  for (const item of data.items) {
    add(line(item.productName));
    add(line(`  ${formatWeightG(item.quantityGrams)}`));
  }

  add(line(divider(W)));
  add(line(`Total Weight: ${formatWeightG(data.totalWeightGrams)}`));
  add(CMD.LF, CMD.LF, CMD.LF);
  add(CMD.FEED_AND_CUT);

  return new Uint8Array(parts);
}
