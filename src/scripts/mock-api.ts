// MOCK_API: dev-only in-memory backend (persisted in sessionStorage so the pay page sees the booking).
// api.ts imports this only under import.meta.env.DEV.
import { DEPOSIT, GIFT_LIMIT, isValidName, isValidNationalId, isValidThaiPhone, normalizePhone } from "../lib/booking"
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
  color: r.color,
  canPay: r.status === "รอโอนเงิน" || r.status === "สลิปไม่ผ่าน",
  ...(r.queue && { queueFrom: r.queue, queueTo: r.queue, giftUnits: r.queue <= GIFT_LIMIT ? 1 : 0 })
})

export async function mockStatus(): Promise<Status> {
  await delay()
  return { ok: true, open: true, closedReason: null, giftLeft: Math.max(0, GIFT_LIMIT - taken()) }
}

export async function mockBook(req: BookReq) {
  await delay()
  if (!isValidName(req.name) || !isValidThaiPhone(req.phone) || !isValidNationalId(req.nationalId) || !req.idCard) {
    return { ok: false, error: "invalid-input", message: "ข้อมูลไม่ถูกต้อง" } as Fail
  }
  const row: Row = {
    code: "RZ5-" + Math.random().toString(16).slice(2, 8).toUpperCase(),
    token: crypto.randomUUID().replace(/-/g, ""),
    phone: normalizePhone(req.phone),
    color: req.colors.join(", "),
    status: "รอโอนเงิน",
    req: { ...req, idCard: "" },
    bookedAt: new Date().toISOString()
  }
  save([...load(), row])
  return { ok: true as const, bookingCode: row.code, token: row.token }
}

export async function mockGet(q: { token?: string; code?: string; phone?: string }): Promise<Booking | Fail> {
  await delay()
  const r = load().find((r) => (q.token ? r.token === q.token : r.code === q.code?.toUpperCase() && r.phone === normalizePhone(q.phone ?? "")))
  return r ? view(r) : notFound
}

export async function mockSlip(token: string): Promise<Booking | Fail> {
  await delay()
  const rows = load()
  const r = rows.find((r) => r.token === token)
  if (!r) return notFound
  r.queue = taken() + 1
  r.status = "รอตรวจสลิป"
  r.slipAt = new Date().toISOString()
  save(rows)
  return view(r)
}

export async function mockDoc(token: string): Promise<BookingDoc | Fail> {
  await delay()
  const r = load().find((r) => r.token === token)
  if (!r) return notFound
  if (!r.queue) return { ok: false, error: "not-paid", message: "ดาวน์โหลดเอกสารได้หลังแนบสลิปการโอน" }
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
