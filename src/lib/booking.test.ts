import { expect, test } from "bun:test"
import {
  SCHEME, brandOf, docNumber, forBuyer, getsThanksGift, isValidNationalId, isValidThaiPhone, normalizeNationalId, normalizePhone, priceLines, priceNote
} from "./booking"

test("thank-you gift: RZ5 slips up to 13 Dec 2569 22:00 Bangkok", () => {
  expect(getsThanksGift("RZ5", "2026-12-13T14:59:59Z")).toBe(true)
  expect(getsThanksGift("RZ5", "2026-12-13T15:00:01Z")).toBe(false)
  expect(getsThanksGift("RZ5", "")).toBe(false)
  expect(getsThanksGift("Hannah", "2026-12-10T04:00:00Z")).toBe(false)
})

test("document number falls back to the booking code, then a dash", () => {
  expect(docNumber({ docNo: "PB-6912-0001", bookingCode: "RZ5-ABC123" })).toBe("PB-6912-0001")
  expect(docNumber({ bookingCode: "RZ5-ABC123" })).toBe("RZ5-ABC123")
  expect(docNumber({ docNo: "", bookingCode: "" })).toBe("-")
})

const aj = { price: 59990, subsidy: 17000, extra: 5000 }

test("forBuyer: deductions only for a buyer who uses the subsidy, nothing without a price", () => {
  expect(forBuyer(aj, "ใช้")).toEqual(aj)
  expect(forBuyer(aj, "ไม่ใช้")).toEqual({ price: 59990, subsidy: 0, extra: 0 })
  expect(forBuyer(aj, "")).toEqual({ price: 59990, subsidy: 0, extra: 0 })
  expect(forBuyer({}, "ใช้")).toBeUndefined()
  expect(forBuyer({ price: 100, subsidy: 5 }, "ใช้")).toEqual({ price: 100, subsidy: 5, extra: 0 })
})

test("priceLines: list price alone, or list price, each deduction, then the estimated net", () => {
  expect(priceLines({ price: 59990, subsidy: 0, extra: 0 })).toEqual([{ label: "ราคาปกติ", baht: "59,990" }])
  expect(priceLines(aj)).toEqual([
    { label: "ราคาปกติ", baht: "59,990" },
    { label: `เงินอุดหนุน${SCHEME}`, baht: "-17,000" },
    { label: "ส่วนลดเพิ่ม", baht: "-5,000" },
    { label: "ราคาโดยประมาณ*", baht: "37,990", net: true }
  ])
  expect(priceLines({ price: 63900, subsidy: 17000, extra: 0 }).map((l) => l.baht)).toEqual(["63,900", "-17,000", "46,900"])
})

test("priceNote: only with a deduction; AJ EV adds its promotion window", () => {
  expect(priceNote("DECO", { price: 63900, subsidy: 0, extra: 0 })).toEqual([])
  expect(priceNote("DECO", { price: 63900, subsidy: 17000, extra: 0 })).toEqual([`*ใช้ได้เมื่อได้รับสิทธิ์${SCHEME}แล้วเท่านั้น เงื่อนไขอาจเปลี่ยนตามโครงการภาครัฐ`])
  expect(priceNote("AJ EV", aj)).toEqual([expect.stringContaining("เงื่อนไขอาจเปลี่ยน"), "โปรโมชั่น AJ EV 4 ม.ค. – 31 มี.ค. 2570"])
})

test("brandOf: the stored brand, else DECO for an old DECO row, else none", () => {
  expect(brandOf({ brand: "AJ EV", model: "AJ EV BEATS" })).toBe("AJ EV")
  expect(brandOf({ model: "RZ5" })).toBe("DECO")
  expect(brandOf({ brand: "", model: "DECO Hannah" })).toBe("DECO")
  expect(brandOf({ brand: "", model: "Yadea GT80" })).toBe("")
})

test("phone: every way a phone or its autofill writes a Thai mobile number", () => {
  for (const p of ["0812345678", "081-234-5678", " 081 234 5678 ", "+66812345678", "+66 81 234 5678", "+66 (0)81 234 5678", "0066812345678", "66812345678", "812345678", "081.234.5678", "๐๘๑๒๓๔๕๖๗๘", "0812345678\u200b"]) {
    expect([p, normalizePhone(p)]).toEqual([p, "0812345678"])
    expect(isValidThaiPhone(p)).toBe(true)
  }
  expect(normalizePhone("661234567")).toBe("0661234567") // 066-123-4567 without its 0, not a country code
  for (const p of ["", "081234567", "08123456789", "1812345678", "+1 415 555 0100"]) expect([p, isValidThaiPhone(p)]).toEqual([p, false])
})

test("national id: Thai digits count too", () => {
  expect(normalizeNationalId("๑-๑๐๑๗-๐๐๒๓๐-๗๐-๘")).toBe("1101700230708")
  expect(isValidNationalId("๑๑๐๑๗๐๐๒๓๐๗๐๘")).toBe(true)
})
