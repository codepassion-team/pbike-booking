import { NotReadyError, book, getStatus } from "./api"
import { $, resetTurnstile, showFile, toJpeg } from "./ui"
import { GIFT_LIMIT, MAX_UNITS, isValidEmail, isValidName, isValidNationalId, isValidThaiPhone, normalizeNationalId, normalizePhone } from "../lib/booking"

const form = $<HTMLFormElement>("#booking-form")
const submit = $<HTMLButtonElement>("#submit")
const formError = $("#form-error")
const botError = $("#bot-err")
const banner = $("#status-banner")
const retry = $<HTMLButtonElement>("#status-retry")

// One id per page load: a retry after a network drop is recognised by the server, not booked twice.
const requestId = crypto.randomUUID()
let open = false

const showBanner = (msg: string, canRetry = false) => {
  $("#status-msg").textContent = msg
  retry.hidden = !canRetry
  banner.hidden = false
}
const fail = (msg: string) => {
  formError.textContent = msg
  formError.hidden = false
}

const qty = () => Number(new FormData(form).get("qty") ?? 1)

function showQty() {
  const n = qty()
  for (const el of document.querySelectorAll<HTMLElement>("[data-unit]")) {
    const on = Number(el.dataset.unit) <= n
    el.hidden = !on
    for (const i of el.querySelectorAll("input")) i.disabled = !on
  }
}

async function load() {
  banner.hidden = true
  try {
    const s = await getStatus()
    open = s.open
    if (!s.open) showBanner("ปิดรับจองแล้ว")
    $("[data-gift-left]").textContent = s.giftLeft.toLocaleString("th-TH")
    const gift = $("#gift")
    gift.hidden = !s.open || s.giftLeft <= 0
    const used = GIFT_LIMIT - s.giftLeft
    gift.querySelector(".gift__track")!.setAttribute("aria-valuenow", String(used))
    // Fill after paint so the bar runs once from empty to the live share.
    requestAnimationFrame(() => requestAnimationFrame(() => gift.style.setProperty("--used", String(used / GIFT_LIMIT))))
  } catch (e) {
    open = false
    if (e instanceof NotReadyError) showBanner("ระบบจองยังไม่พร้อม")
    else showBanner("โหลดข้อมูลไม่สำเร็จ กรุณาลองใหม่", true)
  } finally {
    syncSubmit()
  }
}

form.addEventListener("change", (e) => {
  const t = e.target as HTMLInputElement
  if (t.name === "qty") showQty()
  if (t.type === "file") showFile(t)
  syncSubmit()
})
form.addEventListener("input", syncSubmit)
retry.addEventListener("click", load)

// 1-2345-67890-12-3, the way the number is printed on the card.
const idInput = $<HTMLInputElement>("[data-id-format]")
idInput.addEventListener("input", () => {
  const d = idInput.value.replace(/\D/g, "").slice(0, 13)
  idInput.value = [d.slice(0, 1), d.slice(1, 5), d.slice(5, 10), d.slice(10, 12), d.slice(12)].filter(Boolean).join("-")
})

// First thing still missing, or "" when the form is complete. Drives both the button and the submit guard.
function problem(d: FormData): string {
  const s = (k: string) => String(d.get(k) ?? "").trim()
  const n = qty()
  const colors = Array.from({ length: n }, (_, i) => s(`color-${i + 1}`))
  const idCard = d.get("idCard") as File | null
  if (!isValidName(s("name"))) return "กรุณากรอกชื่อ-นามสกุล"
  if (!isValidThaiPhone(s("phone"))) return "เบอร์โทรศัพท์ต้องเป็นตัวเลข 10 หลัก ขึ้นต้นด้วย 0"
  if (!isValidEmail(s("email"))) return "กรุณากรอกอีเมลให้ถูกต้อง"
  if (!isValidNationalId(s("nationalId"))) return "เลขบัตรประชาชนไม่ถูกต้อง กรุณาตรวจสอบอีกครั้ง"
  if (!idCard?.size) return "กรุณาแนบรูปบัตรประชาชน"
  if (!(n >= 1 && n <= MAX_UNITS) || colors.some((c) => !c)) return n > 1 ? "กรุณาเลือกสีให้ครบทุกคัน" : "กรุณาเลือกสีรถ"
  if (!s("purchase")) return "กรุณาเลือกซื้อสดหรือผ่อน"
  if (!s("konlaKanPlus")) return "กรุณาเลือกว่าจะใช้สิทธิ์คนละคัน Plus หรือไม่"
  if (!d.get("acceptTerms") || !d.get("acceptPdpa")) return "กรุณายอมรับเงื่อนไขและการเก็บข้อมูล"
  return ""
}
const ready = () => !problem(new FormData(form))
const hint = $("#submit-hint")
function syncSubmit() {
  const ok = ready()
  submit.disabled = !open || !ok
  hint.hidden = !open || ok
}

form.addEventListener("submit", async (e) => {
  e.preventDefault()
  formError.hidden = true
  const d = new FormData(form)
  const s = (k: string) => String(d.get(k) ?? "").trim()
  const missing = problem(d)
  if (missing) return fail(missing)
  const n = qty()
  const colors = Array.from({ length: n }, (_, i) => s(`color-${i + 1}`))
  const idCard = d.get("idCard") as File

  const token = s("cf-turnstile-response")
  botError.hidden = !!token
  if (!token) return

  submit.disabled = true
  const label = submit.querySelector("[data-label]")!
  const idle = label.textContent
  label.textContent = "กำลังบันทึกการจอง…"
  submit.setAttribute("aria-busy", "true")
  try {
    let idCardJpeg: string
    try {
      idCardJpeg = await toJpeg(idCard)
    } catch {
      return fail("อ่านไฟล์รูปไม่ได้ กรุณาแนบเป็นรูปภาพ (JPG หรือ PNG)")
    }
    const r = await book({
      requestId,
      name: s("name"),
      phone: normalizePhone(s("phone")),
      email: s("email").toLowerCase(),
      nationalId: normalizeNationalId(s("nationalId")),
      qty: n,
      colors,
      purchase: s("purchase"),
      konlaKanPlus: s("konlaKanPlus"),
      acceptTerms: true,
      acceptPdpa: true,
      idCard: idCardJpeg,
      website: s("website"),
      "cf-turnstile-response": token
    })
    if (r.ok) {
      // The token rides in the hash: it never reaches a server log, and the link is the customer's key.
      location.assign(`/pay/#t=${r.token}`)
      return
    }
    fail(r.message)
    resetTurnstile() // the token is single-use, spent or not
  } catch (err) {
    fail(err instanceof NotReadyError ? "ระบบจองยังไม่พร้อม" : "เชื่อมต่อไม่สำเร็จ กรุณาลองใหม่")
    resetTurnstile()
  } finally {
    label.textContent = idle
    submit.removeAttribute("aria-busy")
    syncSubmit()
  }
})

window.addEventListener("pageshow", (e: PageTransitionEvent) => e.persisted && resetTurnstile())
showQty()
load()
