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
// Suggestions for the "other model" field (customer can still type anything); colours only where the dealer listed them.
export const OTHER_MODELS: Record<string, string[]> = {
  "DECO S45 Standard": ["ขาว", "เขียว", "ดำ"],
  "DECO S45 Plus": ["ขาว", "เขียว", "ดำ"],
  "DECO DX30 Standard": ["ดำ", "ขาว", "แดง"],
  "DECO DX30 Plus": ["ดำ", "ขาว", "แดง"],
  "DECO Bello Standard": ["ฟ้า", "ขาว", "ดำ"],
  "DECO Bello Plus": ["ฟ้า", "ขาว", "ดำ"],
  "DECO Lanzo Standard": ["ขาว", "เทา", "ดำ", "เหลือง", "เขียว"],
  "DECO Lanzo Plus": ["ขาว", "เทา", "ดำ", "เหลือง", "เขียว"],
  "DECO Purra Standard": ["เขียว", "ขาว", "เทา", "น้ำตาลอ่อน", "ม่วง"],
  "DECO Purra Plus": ["เขียว", "ขาว", "เทา", "น้ำตาลอ่อน", "ม่วง"],
  "DECO Hannah": ["แดง", "ฟ้า", "ขาว", "ดำ", "เทา"],
  "DECO Luciano": ["แดง", "ขาว", "เทา", "ดำ", "เขียว"],
  "DECO G-5": ["ขาว", "เทา", "ดำ", "แดง"],
  "DECO Susu": ["เขียว", "ฟ้า", "แดง"],
  "DECO Double Ace": ["ขาว", "แดง", "น้ำเงิน", "เขียว"],
  "DECO Super Ace": ["ขาว", "แดง", "น้ำเงิน", "เขียว"],
  "Yadea GT80-P": ["เทา", "แดง", "ขาว"],
  "Yadea GT80": ["ขาว", "เทาฟ้า", "แดง"],
  "Yadea OSTA": ["ขาว", "เทา", "ดำ"],
  "Yadea GS70": ["ขาว", "เทา", "ดำ"],
  "Yadea RS20-P": ["ครีม", "ดำด้าน", "เทา", "ขาว"],
  "EM Legend Vintage": ["ครีม", "แดง", "ดำ"],
  "EM Legend Pro": ["ขาว", "เทา", "ดำ", "เขียว", "ส้ม", "ฟ้า", "ขาว-ดำ", "ดำ-เทา", "เทา-ขาว"],
  "EM Milano": ["ดำ", "ขาว", "ขาว-ทอง", "ขาว-ม่วง", "ดำ-เขียว", "ดำ-แดง", "ขาว-ดำ"],
  "EM Arena": ["ส้ม-เทา", "น้ำเงิน-ขาว", "แดง-ดำ"],
  "EM Owen Long Range": ["ขาว", "ขาว-น้ำเงิน", "เขียว-ขาว"],
  "Sagasonic Queen": [],
  "Sagasonic Duke": ["ขาว", "เขียว", "เทา", "ส้ม"],
  "Sagasonic Baron": ["ครีม", "ขาว", "ส้มแดง", "เทา", "เขียว"],
  "Sagasonic SA-004Q": ["เทา", "ขาว", "แดง", "น้ำเงิน"],
  "Sagasonic SA-002Q": ["ขาว", "น้ำตาลอ่อน", "เทา", "เขียว", "ดำ", "แดง"],
  // colours from the product pages on aj-ev.com
  "AJ EV NCV": ["เทา", "ขาว"],
  "AJ EV GODDESS": ["ขาว", "เทา", "ดำ", "น้ำเงิน"],
  "AJ EV BEATS": ["ขาวมุก", "แดง", "น้ำเงิน", "เงิน", "ดำ", "ฟ้า"],
  "AJ EV TAURUS": ["เขียว", "แดง", "ขาว", "เทา"]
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
