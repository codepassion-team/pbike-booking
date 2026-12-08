export type Status = { ok: true; open: boolean; closedReason: null | "cutoff" | "closed"; giftLeft: number }
export type BookReq = {
  requestId: string
  name: string
  phone: string
  nationalId: string
  qty: number
  colors: string[]
  purchase: string
  konlaKanPlus: string
  acceptTerms: boolean
  acceptPdpa: boolean
  slip: string
  idCard: string
  website: string
  "cf-turnstile-response"?: string
}
export type BookOk = { ok: true; bookingCode: string; amount?: number; queueFrom?: number; queueTo?: number; giftUnits?: number }
export type BookResult = BookOk | { ok: false; error: string; message: string }

export class NotReadyError extends Error {}

const url = import.meta.env.PUBLIC_BOOKING_API_URL

export async function getStatus(): Promise<Status> {
  if (!url) {
    if (import.meta.env.DEV) return (await import("./mock-api")).mockStatus()
    throw new NotReadyError("PUBLIC_BOOKING_API_URL is not set")
  }
  const data = await (await fetch(url)).json()
  if (!data.ok) throw new Error(data.message ?? "status failed")
  return data
}

export async function book(req: BookReq): Promise<BookResult> {
  if (!url) {
    if (import.meta.env.DEV) return (await import("./mock-api")).mockBook(req)
    throw new NotReadyError("PUBLIC_BOOKING_API_URL is not set")
  }
  // text/plain keeps this a "simple" request: Apps Script cannot answer a CORS preflight.
  const res = await fetch(url, { method: "POST", headers: { "Content-Type": "text/plain;charset=utf-8" }, body: JSON.stringify(req) })
  return res.json()
}
