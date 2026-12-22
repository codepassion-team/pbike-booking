// A row of the รุ่นรถ tab. The price fields are absent when the tab has no trustworthy price. id is what a booking stores in `model`.
export type Model = {
  id: string
  brand: string
  model: string
  colors: string[]
  price?: number
  subsidy?: number
  extra?: number
  gift: string
  link: string
  open: boolean
}
// Staff-edited paragraphs from the ข้อความ tab; blank = hide the heading.
export type Texts = { docs: string; steps: string }
// models: null (or absent, from an older Code.gs) = catalogue unavailable; the form falls back to typed models.
export type Status = { ok: true; open: boolean; closedReason: null | "cutoff" | "closed"; giftLeft: number; models?: Model[] | null; texts?: Texts }
export type BookingStatus = "รอตรวจสลิป" | "ยืนยันแล้ว" | "สลิปไม่ผ่าน" | "ยกเลิก"
export type Booking = {
  ok: true
  bookingCode: string
  token: string
  status: BookingStatus
  amount: number
  model: string
  color: string
  queueFrom?: number
  queueTo?: number
  giftUnits?: number
}
export type BookingDoc = Booking & {
  name: string
  phone: string
  email: string
  nationalId: string // masked
  qty: number
  purchase: string
  konlaKanPlus: string
  bookedAt: string
  slipAt: string
  docNo?: string // running document number; absent on rows from before the back office, and from an older Code.gs
  // Frozen on the row at booking time. Absent from an older Code.gs; price fields absent on rows booked before the catalogue.
  brand?: string
  price?: number
  subsidy?: number
  extra?: number
  gift?: string
  texts?: Texts // /doc/ only; a print job carries one set for all its documents
}
export type PrintDoc = Omit<BookingDoc, "token" | "texts">
export type Fail = { ok: false; error: string; message: string }
export type BookReq = {
  requestId: string
  name: string
  phone: string
  email: string
  nationalId: string
  qty: number
  model: string
  colors: string[]
  purchase: string
  konlaKanPlus: string
  acceptTerms: boolean
  acceptPdpa: boolean
  idCard: string
  slip: string
  website: string
  "cf-turnstile-response"?: string
}

// Step 1 output, kept in sessionStorage until step 2 sends it with the slip.
export type Draft = Omit<BookReq, "slip" | "website" | "cf-turnstile-response">
export const DRAFT_KEY = "booking-draft"

export class NotReadyError extends Error {}

const url = import.meta.env.PUBLIC_BOOKING_API_URL
const mock = () => import("./mock-api")

function need() {
  if (!url && !import.meta.env.DEV) throw new NotReadyError("PUBLIC_BOOKING_API_URL is not set")
  return !url
}
const get = async (qs = "") => (await fetch(url + qs)).json()
// text/plain keeps this a "simple" request: Apps Script cannot answer a CORS preflight.
const post = async (body: object) =>
  (await fetch(url!, { method: "POST", headers: { "Content-Type": "text/plain;charset=utf-8" }, body: JSON.stringify(body) })).json()

export async function getStatus(): Promise<Status> {
  if (need()) return (await mock()).mockStatus()
  const data = await get()
  if (!data.ok) throw new Error(data.message ?? "status failed")
  return data
}

export async function book(req: BookReq): Promise<{ ok: true; bookingCode: string; token: string } | Fail> {
  if (need()) return (await mock()).mockBook(req)
  return post(req)
}

export async function getBooking(token: string): Promise<Booking | Fail> {
  if (need()) return (await mock()).mockGet({ token })
  return get(`?t=${encodeURIComponent(token)}`)
}

export async function getDoc(token: string): Promise<BookingDoc | Fail> {
  if (need()) return (await mock()).mockDoc(token)
  return get(`?t=${encodeURIComponent(token)}&doc=1`)
}

export async function findBooking(code: string, phone: string): Promise<Booking | Fail> {
  if (need()) return (await mock()).mockGet({ code, phone })
  return get(`?code=${encodeURIComponent(code)}&phone=${encodeURIComponent(phone)}`)
}

// One request for a whole print job; the ticket (from the sheet menu) is in the body, never the query string.
export async function getPrintJob(ticket: string): Promise<{ ok: true; data: PrintDoc[]; texts?: Texts } | Fail> {
  if (need()) return (await mock()).mockPrint(ticket)
  return post({ action: "print", ticket })
}
