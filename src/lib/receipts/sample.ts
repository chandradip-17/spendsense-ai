import type { Currency, ISODate } from "@/lib/types";
import { formatDate } from "@/lib/finance/dates";
import { formatMoney, minorFactor } from "@/lib/finance/money";
import type { ReceiptFields } from "./parse";

/**
 * The bundled sample receipt. The picture is drawn in the browser with today's
 * date, so it works offline and stays current. Normal OCR runs on the picture;
 * `fields` is prepared data, used only when OCR cannot run and labelled as such.
 */
const PRICE_LEVEL: Record<Currency, number> = { USD: 1, EUR: 1, GBP: 1, INR: 20, JPY: 150 };

export function sampleReceipt(today: ISODate, currency: Currency) {
  const unit = (n: number) => Math.round(n * PRICE_LEVEL[currency]) * minorFactor(currency);
  const items = [
    { name: "Grilled salmon", amount: unit(26) },
    { name: "Mushroom risotto", amount: unit(21) },
    { name: "Sparkling water", amount: unit(5) },
    { name: "Lemon tart", amount: unit(8) },
  ];
  const subtotal = items.reduce((s, i) => s + i.amount, 0);
  const tax = Math.round(subtotal * 0.08);
  const total = subtotal + tax;
  const fields: ReceiptFields = {
    merchant: "Harvest Table Kitchen",
    date: today,
    total,
    tax,
    category: "Food and Dining",
    currency,
  };
  return { items, subtotal, tax, total, fields };
}

export async function drawSampleReceipt(today: ISODate, currency: Currency): Promise<File> {
  const { items, subtotal, tax, total } = sampleReceipt(today, currency);
  const canvas = document.createElement("canvas");
  canvas.width = 900;
  canvas.height = 1240;
  const c = canvas.getContext("2d")!;
  c.fillStyle = "#fdfcf8";
  c.fillRect(0, 0, 900, 1240);
  c.fillStyle = "#1c1c1c";
  const center = (text: string, y: number, font: string) => {
    c.font = font;
    c.textAlign = "center";
    c.fillText(text, 450, y);
  };
  const row = (left: string, right: string, y: number, font = "34px Arial, sans-serif") => {
    c.font = font;
    c.textAlign = "left";
    c.fillText(left, 90, y);
    c.textAlign = "right";
    c.fillText(right, 810, y);
  };
  const rule = (y: number) => c.fillRect(90, y, 720, 2);
  // Plain digits: the currency code is printed once, which OCR reads reliably.
  const amount = (v: number) => formatMoney(v, currency).replace(/[^\d.,]/g, "");

  center("HARVEST TABLE KITCHEN", 130, "bold 52px Arial, sans-serif");
  center("48 Orchard Lane", 190, "32px Arial, sans-serif");
  center("SAMPLE RECEIPT", 240, "28px Arial, sans-serif");
  rule(290);
  row("Date", formatDate(today, { day: "2-digit", month: "short", year: "numeric" }), 350);
  row("Currency", currency, 405);
  rule(445);
  items.forEach((i, n) => row(i.name, amount(i.amount), 520 + n * 66));
  rule(780);
  row("Subtotal", amount(subtotal), 845);
  row("Sales tax", amount(tax), 905);
  row("TOTAL", amount(total), 1000, "bold 48px Arial, sans-serif");
  rule(1050);
  center("Thank you for dining with us", 1130, "32px Arial, sans-serif");

  const blob = await new Promise<Blob>((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("Could not draw the sample"))), "image/png"),
  );
  return new File([blob], "sample-receipt.png", { type: "image/png" });
}
