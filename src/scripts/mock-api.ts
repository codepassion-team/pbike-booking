// MOCK_API: dev-only in-memory backend (persisted in sessionStorage so the pay page sees the booking).
// api.ts imports this only under import.meta.env.DEV.
import { DEPOSIT, GIFT_LIMIT, RZ5, isValidName, isValidNationalId, isValidThaiPhone, normalizePhone } from "../lib/booking"
import type { BookReq, Booking, BookingDoc, Fail, Status } from "./api"

type Row = { code: string; token: string; phone: string; color: string; status: Booking["status"]; queue?: number; req: BookReq; bookedAt: string; slipAt?: string }
const KEY = "mock-bookings"
const load = (): Row[] => JSON.parse(sessionStorage.getItem(KEY) ?? "[]")
const save = (rows: Row[]) => sessionStorage.setItem(KEY, JSON.stringify(rows))
const PAID_BEFORE = 287 // near the gift limit, so the counter and the split show up in dev
const delay = () => new Promise((r) => setTimeout(r, 500))
const notFound: Fail = { ok: false, error: "not-found", message: "ไม่พบการจอง กรุณาตรวจสอบรหัสจองและเบอร์โทรศัพท์" }

const taken = () => PAID_BEFORE + load().filter((r) => r.queue).length
const view = (r: Row): Booking => ({
  ok: true,
  bookingCode: r.code,
  token: r.token,
  status: r.status,
  amount: DEPOSIT,
  model: r.req.model,
  color: r.color,
  ...(r.queue && { queueFrom: r.queue, queueTo: r.queue, giftUnits: r.queue <= GIFT_LIMIT ? 1 : 0 })
})

export async function mockStatus(): Promise<Status> {
  await delay()
  return { ok: true, open: true, closedReason: null, giftLeft: Math.max(0, GIFT_LIMIT - taken()) }
}

export async function mockBook(req: BookReq) {
  await delay()
  if (!isValidName(req.name) || !isValidThaiPhone(req.phone) || !isValidNationalId(req.nationalId) || !req.idCard || !req.slip) {
    return { ok: false, error: "invalid-input", message: "ข้อมูลไม่ถูกต้อง" } as Fail
  }
  const row: Row = {
    code: "RZ5-" + Math.random().toString(16).slice(2, 8).toUpperCase(),
    token: crypto.randomUUID().replace(/-/g, ""),
    phone: normalizePhone(req.phone),
    color: req.colors.join(", "),
    status: "รอตรวจสลิป",
    queue: req.model === RZ5 ? taken() + 1 : undefined,
    req: { ...req, idCard: "", slip: "" },
    bookedAt: new Date().toISOString(),
    slipAt: new Date().toISOString()
  }
  save([...load(), row])
  return { ok: true as const, bookingCode: row.code, token: row.token }
}

export async function mockGet(q: { token?: string; code?: string; phone?: string }): Promise<Booking | Fail> {
  await delay()
  const r = load().find((r) => (q.token ? r.token === q.token : r.code === q.code?.toUpperCase() && r.phone === normalizePhone(q.phone ?? "")))
  return r ? view(r) : notFound
}

export async function mockDoc(token: string): Promise<BookingDoc | Fail> {
  await delay()
  // Another browser (LINE → Chrome/Safari) has an empty sessionStorage, so fall back to a sample booking to keep the page testable.
  const r = load().find((r) => r.token === token) ?? (token ? sampleRow(token) : undefined)
  if (!r) return notFound
  if (!r.slipAt) return { ok: false, error: "not-paid", message: "ดาวน์โหลดเอกสารได้หลังแนบสลิปการโอน" }
  const id = r.req.nationalId
  return {
    ...view(r),
    name: r.req.name,
    phone: r.phone,
    email: r.req.email,
    nationalId: `${id[0]}-XXXX-XXXXX-${id.slice(10, 12)}-${id[12]}`,
    qty: r.req.qty,
    purchase: r.req.purchase,
    konlaKanPlus: r.req.konlaKanPlus,
    bookedAt: r.bookedAt,
    slipAt: r.slipAt ?? ""
  }
}

const sampleRow = (token: string): Row => ({
  code: "RZ5-MOCK01",
  token,
  phone: "0812345678",
  color: "ขาว",
  status: "รอตรวจสลิป",
  queue: 1,
  req: { name: "ตัวอย่าง จาก mock", phone: "0812345678", email: "mock@example.com", nationalId: "1234567891232", qty: 1, model: RZ5, colors: ["ขาว"], purchase: "ซื้อสด", konlaKanPlus: "ไม่ใช้", idCard: "", slip: "" } as BookReq,
  bookedAt: new Date().toISOString(),
  slipAt: new Date().toISOString()
})
