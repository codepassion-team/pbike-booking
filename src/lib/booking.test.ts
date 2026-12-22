import { expect, test } from "bun:test"
import { docNumber, getsThanksGift } from "./booking"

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
