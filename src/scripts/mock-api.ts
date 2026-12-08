// MOCK_API: dev-only in-memory backend. api.ts imports this only under import.meta.env.DEV.
import { GIFT_LIMIT, isValidName, isValidNationalId, isValidThaiPhone } from "../lib/booking"
import type { BookReq, BookResult, Status } from "./api"

let taken = 287 // near the gift limit, so the split shows up in dev
const delay = () => new Promise((r) => setTimeout(r, 600))

export async function mockStatus(): Promise<Status> {
  await delay()
  return { ok: true, open: true, closedReason: null, giftLeft: Math.max(0, GIFT_LIMIT - taken) }
}

export async function mockBook(req: BookReq): Promise<BookResult> {
  await delay()
  if (!isValidName(req.name) || !isValidThaiPhone(req.phone) || !isValidNationalId(req.nationalId) || !req.slip || !req.idCard) {
    return { ok: false, error: "invalid-input", message: "ข้อมูลไม่ถูกต้อง" }
  }
  const queueFrom = taken + 1
  taken += req.qty
  return {
    ok: true,
    bookingCode: "RZ5-" + Math.random().toString(16).slice(2, 8).toUpperCase(),
    amount: req.qty * 1000,
    queueFrom,
    queueTo: taken,
    giftUnits: Math.max(0, Math.min(req.qty, GIFT_LIMIT - queueFrom + 1))
  }
}
