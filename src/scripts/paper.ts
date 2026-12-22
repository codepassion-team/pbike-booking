// Fills a booking document (components/Paper.astro) from a booking. Shared by /doc/ and /print/.
import { BRAND_LOGOS, RZ5, THANKS_GIFTS, brandOf, docNumber, getsThanksGift, modelLabel, priceLines, priceNote } from "../lib/booking"
import type { PrintDoc, Texts } from "./api"
import { $ } from "./ui"

const STAMP: Record<string, string> = { รอตรวจสลิป: "ได้รับสลิปแล้ว · รอตรวจ", ยืนยันแล้ว: "ชำระแล้ว · ยืนยันการจอง" }

// A date the sheet could not parse (typed by staff) is shown as written.
export const date = (iso: string, dateStyle: "long" | "short" = "long") => {
  if (!iso) return "-"
  const t = Date.parse(iso)
  return isNaN(t) ? iso : new Date(t).toLocaleString("th-TH", { timeZone: "Asia/Bangkok", dateStyle, timeStyle: "short" })
}

// The price table from the booking's frozen quote; no price on the row (an old booking) hides the section. All staff text goes in as text.
function fillPrice(root: ParentNode, b: PrintDoc, brand: string) {
  const section = $("[data-price]", root)
  section.hidden = b.price === undefined
  if (section.hidden) return
  const p = { price: b.price!, subsidy: b.subsidy ?? 0, extra: b.extra ?? 0 }
  $("[data-price-rows]", root).replaceChildren(
    ...priceLines(p).map((l) => {
      const tr = document.createElement("tr")
      if (l.net) tr.dataset.net = ""
      tr.append(Object.assign(document.createElement("th"), { textContent: l.label }), Object.assign(document.createElement("td"), { textContent: l.baht + " บาท" }))
      return tr
    })
  )
  $("[data-price-notes]", root).replaceChildren(...priceNote(brand, p).map((n) => Object.assign(document.createElement("p"), { textContent: n })))
}

export function fillPaper(root: ParentNode, b: PrintDoc, texts?: Texts) {
  const set = (k: string, v: string) => ($(`[data-f="${k}"]`, root).textContent = v)
  const brand = brandOf(b)
  const logo = BRAND_LOGOS[brand]
  const img = $<HTMLImageElement>("[data-brand-logo]", root)
  img.hidden = !logo
  if (logo) Object.assign(img, { src: logo, alt: brand })
  const name = $("[data-brand-text]", root)
  name.hidden = !!logo || !brand
  name.textContent = brand
  set("title", `ใบจองรถมอเตอร์ไซค์ไฟฟ้า${brand ? " " + brand : ""} (ออนไลน์)`)
  fillPrice(root, b, brand)
  for (const k of ["docs", "steps"] as const) {
    const text = texts?.[k] ?? ""
    $(`[data-text="${k}"]`, root).hidden = !text
    set(k, text)
  }
  $("[data-texts]", root).hidden = !texts?.docs && !texts?.steps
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
  // The RZ5 thank-you set first, then the gift frozen on the row, then what the page said before the catalogue.
  set("gift", getsThanksGift(b.model, b.slipAt) ? THANKS_GIFTS.join("\n") : b.gift || (b.model === RZ5 ? "-" : "ตามโปรโมชั่นของรุ่น"))
  set("status", STAMP[b.status] ?? b.status)
  $("[data-f='status']", root).dataset.status = b.status
}
