// MOCK_API: dev-only in-memory backend (persisted in sessionStorage so the pay page sees the booking).
// api.ts imports this only under import.meta.env.DEV.
import { DEPOSIT, GIFT_LIMIT, RZ5, isValidName, isValidNationalId, isValidThaiPhone, normalizePhone } from "../lib/booking"
import type { BookReq, Booking, BookingDoc, Fail, PrintDoc, Status } from "./api"

type Row = { code: string; token: string; phone: string; color: string; status: Booking["status"]; queue?: number; req: BookReq; bookedAt: string; slipAt?: string; docNo?: string }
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
    slipAt: new Date().toISOString(),
    docNo: docNoOf(load().length + 1)
  }
  save([...load(), row])
  return { ok: true as const, bookingCode: row.code, token: row.token }
}

export async function mockGet(q: { token?: string; code?: string; phone?: string }): Promise<Booking | Fail> {
  await delay()
  const r = load().find((r) => (q.token ? r.token === q.token : r.code === q.code?.toUpperCase() && r.phone === normalizePhone(q.phone ?? "")))
  return r ? view(r) : notFound
}

const docNoOf = (n: number) => `PB-6912-${String(n).padStart(4, "0")}`

function docOf(r: Row): BookingDoc {
  const id = r.req.nationalId
  return {
    ...view(r),
    docNo: r.docNo,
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

export async function mockDoc(token: string): Promise<BookingDoc | Fail> {
  await delay()
  // Another browser (LINE → Chrome/Safari) has an empty sessionStorage, so fall back to a sample booking to keep the page testable.
  // Token "old" is a booking from before running numbers: no docNo.
  const r = load().find((r) => r.token === token) ?? (token ? sampleRow(token, token === "old" ? 2 : 0) : undefined)
  if (!r) return notFound
  if (!r.slipAt) return { ok: false, error: "not-paid", message: "ดาวน์โหลดเอกสารได้หลังแนบสลิปการโอน" }
  return docOf(r)
}

// Ticket "5" = five sample bookings (a number); anything else is an expired link.
export async function mockPrint(ticket: string): Promise<{ ok: true; data: PrintDoc[] } | Fail> {
  await delay()
  const n = /^\d+$/.test(ticket) ? Math.min(Number(ticket), 1000) : 0
  if (!n) return { ok: false, error: "expired", message: "ลิงก์พิมพ์หมดอายุ กรุณาสั่งพิมพ์จากเมนูใบจองใน Sheet อีกครั้ง" }
  return {
    ok: true,
    data: Array.from({ length: n }, (_, i) => {
      const { token: _token, ...doc } = docOf(sampleRow("t" + i, i))
      return doc
    })
  }
}

const SAMPLE_MODELS = [RZ5, "DECO Hannah", "Yadea GT80", "EM Legend Pro"]
const SAMPLE_NAMES = ["ตัวอย่าง จาก mock", "สมชาย ใจดี", "นางสาวพิมพ์ลดา ศรีสุวรรณวัฒนาพงศ์ทรัพย์ไพศาล", "John Smith"]
// i varies model, name and status; i = 2 has no docNo (an old booking).
const sampleRow = (token: string, i = 0): Row => {
  const model = SAMPLE_MODELS[i % SAMPLE_MODELS.length]
  const at = new Date(Date.now() - i * 3600e3).toISOString()
  return {
    code: "RZ5-MOCK" + String(i + 1).padStart(2, "0"),
    token,
    phone: "0812345678",
    color: model === RZ5 ? "ขาว" : "แดง",
    status: i % 3 === 1 ? "ยืนยันแล้ว" : "รอตรวจสลิป",
    queue: model === RZ5 ? i + 1 : undefined,
    req: { name: SAMPLE_NAMES[i % SAMPLE_NAMES.length], phone: "0812345678", email: "mock@example.com", nationalId: "1234567891232", qty: 1, model, colors: ["ขาว"], purchase: "ซื้อสด", konlaKanPlus: "ไม่ใช้", idCard: "", slip: "" } as BookReq,
    bookedAt: at,
    slipAt: at,
    docNo: i === 2 ? undefined : docNoOf(i + 1)
  }
}
