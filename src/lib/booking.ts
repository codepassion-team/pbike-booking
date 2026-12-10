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
export const MAX_UNITS = 1 // confirmed: one unit per booking
export const DEPOSIT = 1000
export const GIFT_LIMIT = 300
// The 300-unit gift quota filled from booth bookings, so every RZ5 slip in by the deadline gets DECO's thank-you set instead.
export const THANKS_GIFTS = ["เสื้อยืด RZ5 สีดำ 1 ตัว", "ที่จับมือถือ 1 ชิ้น", "หมวกกันน็อค 1 ใบ", "กระเป๋าผ้า DECO สีขาว 1 ใบ"]
export const THANKS_UNTIL = Date.parse("2026-12-13T22:00:00+07:00")
export const THANKS_UNTIL_LABEL = "13 ธันวาคม 2569 เวลา 22.00 น."
export const getsThanksGift = (model: string, slipAt: string) => model === RZ5 && !!slipAt && Date.parse(slipAt) <= THANKS_UNTIL

export const normalizePhone = (s: string) => s.replace(/[\s-]/g, "")
export const isValidThaiPhone = (s: string) => /^0\d{9}$/.test(normalizePhone(s))
export const isValidName = (s: string) => {
  const n = s.trim().length
  return n >= 2 && n <= 100
}

export const isValidEmail = (s: string) => s.trim().length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s.trim())

export const normalizeNationalId = (s: string) => s.replace(/\D/g, "")
export function isValidNationalId(s: string) {
  const d = normalizeNationalId(s)
  if (!/^\d{13}$/.test(d)) return false
  let sum = 0
  for (let i = 0; i < 12; i++) sum += Number(d[i]) * (13 - i)
  return (11 - (sum % 11)) % 10 === Number(d[12])
}
