// MOCK_API: dev-only in-memory backend (persisted in sessionStorage so the pay page sees the booking).
// api.ts imports this only under import.meta.env.DEV.
// URL ?mock= picks a scenario: nocat (no catalogue), slow (status takes 5 s), closed (every model closed), blank (no texts), long (texts and gifts at the sheet's cap).
import { COLORS, DEPOSIT, GIFT_LIMIT, RZ5, forBuyer, isValidName, isValidNationalId, isValidThaiPhone, normalizePhone } from "../lib/booking"
import type { BookReq, Booking, BookingDoc, Fail, Model, PrintDoc, Status, Texts } from "./api"

type Row = { code: string; token: string; phone: string; color: string; status: Booking["status"]; queue?: number; req: BookReq; bookedAt: string; slipAt?: string; docNo?: string; snap?: Partial<BookingDoc> }
const scenario = () => new URLSearchParams(location.search).get("mock")
// n lines that together fill `chars` characters, so `long` is the Sheet's cap exactly (12 lines / 600, 6 lines / 200).
const CAP_LINES = (n: number, chars: number) => {
  const width = Math.floor((chars - (n - 1)) / n)
  return Array.from({ length: n }, (_, i) => `${i + 1}. ตัวอย่างข้อความยาวสำหรับทดสอบการพิมพ์ให้พอดีหนึ่งหน้า A4`.slice(0, width)).join("\n")
}
const model = (brand: string, name: string, colors: string[] = [], rest: Partial<Model> = {}): Model => ({ id: `${brand} ${name}`, brand, model: name, colors, gift: "", link: "", open: true, ...rest })
const MODELS: Model[] = [
  model("DECO", "RZ5", [...COLORS], { id: RZ5, price: 63900, subsidy: 17000, extra: 0 }),
  model("DECO", "Hannah", ["แดง", "ฟ้า", "ขาว", "ดำ", "เทา"]),
  model("DECO", "Luciano", ["แดง", "ขาว"], { link: "https://example.com/deco-luciano" }),
  model("Yadea", "GT80", ["ขาว", "เทาฟ้า"], { price: 45000, subsidy: 17000, extra: 0 }),
  model("Yadea", "OSTA", ["ขาว", "ดำ"], { open: false }),
  model("EM", "Legend Pro"),
  model("AJ EV", "NCV"),
  model("AJ EV", "BEATS", [], { price: 59990, subsidy: 17000, extra: 5000, gift: "หมวกกันน็อค AJ EV 1 ใบ" })
]
const catalogue = (): Model[] =>
  MODELS.map((m) => ({ ...m, open: m.open && scenario() !== "closed", gift: scenario() === "long" ? CAP_LINES(6, 200) : m.gift }))
const texts = (): Texts =>
  scenario() === "blank"
    ? { docs: "", steps: "" }
    : scenario() === "long"
      ? { docs: CAP_LINES(12, 600), steps: CAP_LINES(12, 600) }
      : { docs: "บัตรประชาชนตัวจริง\nทะเบียนบ้าน (ถ้าซื้อผ่อน)\nสลิปโอนเงินค่าจอง", steps: "1. ลงทะเบียนสิทธิ์ตามหลักเกณฑ์ภาครัฐ\n2. แจ้งสิทธิ์ที่ร้านก่อนทำสัญญา\n3. ชำระส่วนที่เหลือตอนรับรถ" }
const brandOf = (id: string) => catalogue().find((m) => m.id === id)?.brand ?? ""
const KEY = "mock-bookings"
const load = (): Row[] => JSON.parse(sessionStorage.getItem(KEY) ?? "[]")
const save = (rows: Row[]) => sessionStorage.setItem(KEY, JSON.stringify(rows))
const PAID_BEFORE = 287 // near the gift limit, so the counter and the split show up in dev
const delay = (ms = 500) => new Promise((r) => setTimeout(r, ms))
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
  await delay(scenario() === "slow" ? 5000 : 500)
  const nocat = scenario() === "nocat"
  return { ok: true, open: true, closedReason: null, giftLeft: Math.max(0, GIFT_LIMIT - taken()), models: nocat ? null : catalogue(), texts: nocat ? { docs: "", steps: "" } : texts() }
}

// The tab's price for this buyer, frozen on the row like the server does.
const freeze = (id: string, plus: string): Partial<BookingDoc> => {
  const m = catalogue().find((m) => m.id === id)
  return m ? { ...forBuyer(m, plus), gift: m.gift } : {}
}

export async function mockBook(req: BookReq) {
  await delay()
  if (!isValidName(req.name) || !isValidThaiPhone(req.phone) || !isValidNationalId(req.nationalId) || !req.idCard || !req.slip) {
    return { ok: false, error: "invalid-input", message: "ข้อมูลไม่ถูกต้อง" } as Fail
  }
  if (catalogue().some((m) => m.id === req.model && !m.open)) return { ok: false, error: "model-closed", message: "รุ่นนี้ปิดรับจองแล้ว หากโอนเงินแล้ว กรุณาติดต่อ 063-832-3868 พร้อมสลิป" } as Fail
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
    docNo: docNoOf(load().length + 1),
    snap: freeze(req.model, req.konlaKanPlus)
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
    slipAt: r.slipAt ?? "",
    brand: brandOf(r.req.model),
    ...r.snap
  }
}

export async function mockDoc(token: string): Promise<BookingDoc | Fail> {
  await delay()
  // Another browser (LINE → Chrome/Safari) has an empty sessionStorage, so fall back to a sample booking to keep the page testable.
  // Token "old" is a booking from before running numbers: no docNo.
  // Tokens: old = no running number and no price; aj = AJ EV BEATS with the subsidy; yadea = a brand with no logo file.
  const r = load().find((r) => r.token === token) ?? (token ? sampleRow(token, TOKENS[token] ?? 0) : undefined)
  if (!r) return notFound
  if (!r.slipAt) return { ok: false, error: "not-paid", message: "ดาวน์โหลดเอกสารได้หลังแนบสลิปการโอน" }
  return { ...docOf(r), texts: texts() }
}

// Ticket "5" = five sample bookings (a number); anything else is an expired link.
export async function mockPrint(ticket: string): Promise<{ ok: true; data: PrintDoc[]; texts: Texts } | Fail> {
  await delay()
  const n = /^\d+$/.test(ticket) ? Math.min(Number(ticket), 1000) : 0
  if (!n) return { ok: false, error: "expired", message: "ลิงก์พิมพ์หมดอายุ กรุณาสั่งพิมพ์จากเมนูใบจองใน Sheet อีกครั้ง" }
  return {
    ok: true,
    data: Array.from({ length: n }, (_, i) => {
      const { token: _token, ...doc } = docOf(sampleRow("t" + i, i))
      return doc
    }),
    texts: texts()
  }
}

const SAMPLE_MODELS = [RZ5, "DECO Hannah", "Yadea GT80", "EM Legend Pro", "AJ EV BEATS"]
const TOKENS: Record<string, number> = { old: 2, aj: 4, yadea: 2 }
const SAMPLE_NAMES = ["ตัวอย่าง จาก mock", "สมชาย ใจดี", "นางสาวพิมพ์ลดา ศรีสุวรรณวัฒนาพงศ์ทรัพย์ไพศาล", "John Smith"]
// i varies model, name and status; i = 2 is an old booking (no docNo, no price) unless the token is yadea.
const sampleRow = (token: string, i = 0): Row => {
  const model = SAMPLE_MODELS[i % SAMPLE_MODELS.length]
  const old = i === 2 && token !== "yadea"
  const plus = i % 2 === 0 ? "ใช้" : "ไม่ใช้"
  const at = new Date(Date.now() - i * 3600e3).toISOString()
  return {
    code: "RZ5-MOCK" + String(i + 1).padStart(2, "0"),
    token,
    phone: "0812345678",
    color: model === RZ5 ? "ขาว" : "แดง",
    status: i % 3 === 1 ? "ยืนยันแล้ว" : "รอตรวจสลิป",
    queue: model === RZ5 ? i + 1 : undefined,
    req: { name: SAMPLE_NAMES[i % SAMPLE_NAMES.length], phone: "0812345678", email: "mock@example.com", nationalId: "1234567891232", qty: 1, model, colors: ["ขาว"], purchase: "ซื้อสด", konlaKanPlus: plus, idCard: "", slip: "" } as BookReq,
    bookedAt: at,
    slipAt: at,
    docNo: old ? undefined : docNoOf(i + 1),
    snap: old ? undefined : freeze(model, plus)
  }
}
