// Fills a booking document (components/Paper.astro) from a booking. Shared by /doc/ and /print/.
import { RZ5, THANKS_GIFTS, docNumber, getsThanksGift, modelLabel } from "../lib/booking"
import type { PrintDoc } from "./api"
import { $ } from "./ui"

const STAMP: Record<string, string> = { รอตรวจสลิป: "ได้รับสลิปแล้ว · รอตรวจ", ยืนยันแล้ว: "ชำระแล้ว · ยืนยันการจอง" }

// A date the sheet could not parse (typed by staff) is shown as written.
export const date = (iso: string, dateStyle: "long" | "short" = "long") => {
  if (!iso) return "-"
  const t = Date.parse(iso)
  return isNaN(t) ? iso : new Date(t).toLocaleString("th-TH", { timeZone: "Asia/Bangkok", dateStyle, timeStyle: "short" })
}

export function fillPaper(root: ParentNode, b: PrintDoc) {
  const set = (k: string, v: string) => ($(`[data-f="${k}"]`, root).textContent = v)
  for (const k of ["name", "nationalId", "phone", "email", "color", "purchase", "konlaKanPlus"] as const) set(k, b[k])
  set("docNo", docNumber(b))
  set("bookingCode", b.bookingCode)
  // The booking code stays visible beside the running number: /status/ still needs it, and this PDF is the customer's record.
  root.querySelectorAll<HTMLElement>("[data-code-row]").forEach((el) => (el.hidden = !(b.docNo && b.bookingCode)))
  set("bookedAt", date(b.bookedAt))
  set("slipAt", date(b.slipAt))
  set("amount", b.amount.toLocaleString("th-TH"))
  set("qty", String(b.qty))
  set("model", modelLabel(b.model))
  set("gift", b.model !== RZ5 ? "ตามโปรโมชั่นของรุ่น" : getsThanksGift(b.model, b.slipAt) ? THANKS_GIFTS.join("\n") : "-")
  set("status", STAMP[b.status] ?? b.status)
  $("[data-f='status']", root).dataset.status = b.status
}
