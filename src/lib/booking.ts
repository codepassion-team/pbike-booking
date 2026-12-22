// Values the customer has not confirmed yet live here: change them, rebuild, and mirror them in apps-script/Code.gs.
export const COLORS = ["ขาว", "เทา", "ดำ"] as const
// Official colour names (Motor Expo 2026 launch). The sheet stores the Thai value.
export const COLOR_NAMES: Record<(typeof COLORS)[number], { en: string; hex: string }> = {
  ขาว: { en: "Glacier White", hex: "#E9ECEE" },
  เทา: { en: "Misty Gray", hex: "#7C8288" },
  ดำ: { en: "Obsidian Black", hex: "#141618" }
}
// Bookings for any other DECO model carry the model and colour as typed, and stay out of the RZ5 gift queue.
export const RZ5 = "RZ5"
export const modelLabel = (m: string) => (m === RZ5 ? "DECO RZ5" : m)
// The number on the booking document: the running number when staff back office issued one, else the booking code.
export const docNumber = (b: { docNo?: string; bookingCode?: string }) => b.docNo || b.bookingCode || "-"
export const MAX_UNITS = 1 // confirmed: one unit per booking
export const DEPOSIT = 1000
// The government subsidy scheme as buyers read it. The stored answer stays ใช้ / ไม่ใช้ and the API field konlaKanPlus keeps its name.
export const SCHEME = "มอเตอร์ไซค์ช่วยไทยพลัส"
// A brand's logo on the booking document; a brand without a file prints its name as text. Add a logo = file in public/ + a line here.
export const BRAND_LOGOS: Record<string, string> = { DECO: "/logo-deco.png" }
export const brandOf = (b: { brand?: string; model: string }) => b.brand || (modelLabel(b.model).startsWith("DECO") ? "DECO" : "")

export type Price = { price: number; subsidy: number; extra: number }
// What a model costs this buyer: the deductions count only for a buyer who uses the subsidy. undefined = no price to show.
export function forBuyer(m: { price?: number; subsidy?: number; extra?: number }, plus: string): Price | undefined {
  if (m.price === undefined) return undefined
  const use = plus === "ใช้"
  return { price: m.price, subsidy: use ? (m.subsidy ?? 0) : 0, extra: use ? (m.extra ?? 0) : 0 }
}
const baht = (n: number) => n.toLocaleString("th-TH")
// Rows of the price table. The net is derived here, never stored, and appears only when something is deducted.
export function priceLines(p: Price): { label: string; baht: string; net?: true }[] {
  const lines: { label: string; baht: string; net?: true }[] = [{ label: "ราคาปกติ", baht: baht(p.price) }]
  if (p.subsidy) lines.push({ label: `เงินอุดหนุน${SCHEME}`, baht: "-" + baht(p.subsidy) })
  if (p.extra) lines.push({ label: "ส่วนลดเพิ่ม", baht: "-" + baht(p.extra) })
  if (p.subsidy || p.extra) lines.push({ label: "ราคาโดยประมาณ*", baht: baht(p.price - p.subsidy - p.extra), net: true })
  return lines
}
// Every promotional number carries its condition.
export function priceNote(brand: string, p: Price): string[] {
  if (!p.subsidy && !p.extra) return []
  const notes = [`*ใช้ได้เมื่อได้รับสิทธิ์${SCHEME}แล้วเท่านั้น เงื่อนไขอาจเปลี่ยนตามโครงการภาครัฐ`]
  if (brand === "AJ EV") notes.push("โปรโมชั่น AJ EV 4 ม.ค. – 31 มี.ค. 2570")
  return notes
}
export const GIFT_LIMIT = 300
// The 300-unit gift quota filled from booth bookings, so every RZ5 slip in by the deadline gets DECO's thank-you set instead.
export const THANKS_GIFTS = ["เสื้อยืด RZ5 สีดำ 1 ตัว", "ที่จับมือถือ 1 ชิ้น", "หมวกกันน็อค 1 ใบ", "กระเป๋าผ้า DECO สีขาว 1 ใบ"]
export const THANKS_UNTIL = Date.parse("2026-12-13T22:00:00+07:00")
export const getsThanksGift = (model: string, slipAt: string) => model === RZ5 && !!slipAt && Date.parse(slipAt) <= THANKS_UNTIL

const digits = (s: string) => s.replace(/[๐-๙]/g, (c) => String(c.charCodeAt(0) - 0x0e50)).replace(/\D/g, "")
// Phones autofill +66 81 234 5678; the sheet keeps 0812345678.
export const normalizePhone = (s: string) => {
  const d = digits(s).replace(/^(?:00)?66(?=0?\d{9}$)/, "")
  return d.length === 9 && d[0] !== "0" ? "0" + d : d
}
export const isValidThaiPhone = (s: string) => /^0\d{9}$/.test(normalizePhone(s))
export const isValidName = (s: string) => {
  const n = s.trim().length
  return n >= 2 && n <= 100
}

export const isValidEmail = (s: string) => s.trim().length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s.trim())

export const normalizeNationalId = digits
export function isValidNationalId(s: string) {
  const d = normalizeNationalId(s)
  if (!/^\d{13}$/.test(d)) return false
  let sum = 0
  for (let i = 0; i < 12; i++) sum += Number(d[i]) * (13 - i)
  return (11 - (sum % 11)) % 10 === Number(d[12])
}
