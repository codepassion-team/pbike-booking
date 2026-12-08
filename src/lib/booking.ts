// Values the customer has not confirmed yet live here: change them, rebuild, and mirror them in apps-script/Code.gs.
export const COLORS = ["ขาว", "เทา", "ดำ"] as const
// Official colour names (Motor Expo 2026 launch). The sheet stores the Thai value.
export const COLOR_NAMES: Record<(typeof COLORS)[number], { en: string; hex: string }> = {
  ขาว: { en: "Glacier White", hex: "#E9ECEE" },
  เทา: { en: "Misty Gray", hex: "#7C8288" },
  ดำ: { en: "Obsidian Black", hex: "#141618" }
}
export const MAX_UNITS = 1 // confirmed: one unit per booking
export const DEPOSIT = 1000
export const GIFT_LIMIT = 300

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

// CRC-16/CCITT-FALSE, as EMVCo QR requires.
export function crc16(s: string) {
  let crc = 0xffff
  for (let i = 0; i < s.length; i++) {
    crc ^= s.charCodeAt(i) << 8
    for (let j = 0; j < 8; j++) crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff
  }
  return crc.toString(16).toUpperCase().padStart(4, "0")
}

const tlv = (id: string, v: string) => id + String(v.length).padStart(2, "0") + v

// Thai PromptPay QR with a fixed amount. id = 13-digit tax/national id, or a 10-digit mobile number.
export function promptPayPayload(id: string, amount: number) {
  const target = id.replace(/\D/g, "")
  const account = target.length === 13 ? tlv("02", target) : tlv("01", ("0000000000000" + target.replace(/^0/, "66")).slice(-13))
  const body =
    tlv("00", "01") +
    tlv("01", "12") +
    tlv("29", tlv("00", "A000000677010111") + account) +
    tlv("58", "TH") +
    tlv("53", "764") +
    tlv("54", amount.toFixed(2)) +
    "6304"
  return body + crc16(body)
}
