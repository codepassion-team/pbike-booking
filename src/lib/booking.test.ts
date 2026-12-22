import { expect, test } from "bun:test"
import { docNumber, getsThanksGift, isValidNationalId, isValidThaiPhone, normalizeNationalId, normalizePhone } from "./booking"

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
