import { NotReadyError, book, getStatus } from "./api"
import { DEPOSIT, MAX_UNITS, isValidName, isValidNationalId, isValidThaiPhone, normalizeNationalId, normalizePhone } from "../lib/booking"

const $ = <T extends HTMLElement>(sel: string) => document.querySelector<T>(sel)!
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
const resetTurnstile = () => window.turnstile?.reset("#ts-form")

function qty() {
  return Number(new FormData(form).get("qty") ?? 1)
}

function showQty() {
  const n = qty()
  for (const el of document.querySelectorAll<HTMLElement>("[data-unit]")) {
    const on = Number(el.dataset.unit) <= n
    el.hidden = !on
    el.querySelector("select")!.disabled = !on
  }
  for (const el of document.querySelectorAll<HTMLElement>("[data-qr]")) el.hidden = Number(el.dataset.qr) !== n
  $("[data-amount]").textContent = (n * DEPOSIT).toLocaleString("th-TH")
}

async function load() {
  banner.hidden = true
  try {
    const s = await getStatus()
    open = s.open
    if (!s.open) showBanner("ปิดรับจองแล้ว")
    $("[data-gift-left]").textContent = String(s.giftLeft)
    $("#gift-left").hidden = !s.open || s.giftLeft <= 0
  } catch (e) {
    open = false
    if (e instanceof NotReadyError) showBanner("ระบบจองยังไม่พร้อม")
    else showBanner("โหลดข้อมูลไม่สำเร็จ กรุณาลองใหม่", true)
  } finally {
    submit.disabled = !open
  }
}

// Phone photos are 3–10 MB; shrink to a readable JPEG so the upload is fast and fits Apps Script.
async function toJpeg(file: File, max = 1600): Promise<string> {
  const bmp = await createImageBitmap(file)
  const scale = Math.min(1, max / Math.max(bmp.width, bmp.height))
  const canvas = document.createElement("canvas")
  canvas.width = Math.round(bmp.width * scale)
  canvas.height = Math.round(bmp.height * scale)
  canvas.getContext("2d")!.drawImage(bmp, 0, 0, canvas.width, canvas.height)
  return canvas.toDataURL("image/jpeg", 0.82)
}

form.addEventListener("change", (e) => (e.target as HTMLInputElement).name === "qty" && showQty())
retry.addEventListener("click", load)

form.addEventListener("submit", async (e) => {
  e.preventDefault()
  formError.hidden = true
  const d = new FormData(form)
  const s = (k: string) => String(d.get(k) ?? "").trim()
  const n = qty()
  const colors = Array.from({ length: n }, (_, i) => s(`color-${i + 1}`))
  const slip = d.get("slip") as File | null
  const idCard = d.get("idCard") as File | null

  if (!isValidName(s("name"))) return fail("กรุณากรอกชื่อ-นามสกุล")
  if (!isValidThaiPhone(s("phone"))) return fail("เบอร์โทรศัพท์ต้องเป็นตัวเลข 10 หลัก ขึ้นต้นด้วย 0")
  if (!isValidNationalId(s("nationalId"))) return fail("เลขบัตรประชาชนไม่ถูกต้อง กรุณาตรวจสอบอีกครั้ง")
  if (!(n >= 1 && n <= MAX_UNITS) || colors.some((c) => !c)) return fail("กรุณาเลือกสีให้ครบทุกคัน")
  if (!s("purchase")) return fail("กรุณาเลือกซื้อสดหรือผ่อน")
  if (!s("konlaKanPlus")) return fail("กรุณาเลือกว่าจะใช้สิทธิ์คนละคัน Plus หรือไม่")
  if (!slip?.size) return fail("กรุณาแนบสลิปการโอน")
  if (!idCard?.size) return fail("กรุณาแนบรูปบัตรประชาชน")
  if (!d.get("acceptTerms") || !d.get("acceptPdpa")) return fail("กรุณายอมรับเงื่อนไขและการเก็บข้อมูล")

  const token = s("cf-turnstile-response")
  botError.hidden = !!token
  if (!token) return

  submit.disabled = true
  submit.textContent = "กำลังส่ง…"
  try {
    let images: [string, string]
    try {
      images = await Promise.all([toJpeg(slip), toJpeg(idCard)])
    } catch {
      return fail("อ่านไฟล์รูปไม่ได้ กรุณาแนบเป็นรูปภาพ (JPG หรือ PNG)")
    }
    const r = await book({
      requestId,
      name: s("name"),
      phone: normalizePhone(s("phone")),
      nationalId: normalizeNationalId(s("nationalId")),
      qty: n,
      colors,
      purchase: s("purchase"),
      konlaKanPlus: s("konlaKanPlus"),
      acceptTerms: true,
      acceptPdpa: true,
      slip: images[0],
      idCard: images[1],
      website: s("website"),
      "cf-turnstile-response": token
    })
    if (r.ok) {
      // No personal data in the URL: it ends up in logs and history.
      const qs = new URLSearchParams({ code: r.bookingCode })
      if (r.queueFrom) qs.set("q", r.queueFrom === r.queueTo ? `${r.queueFrom}` : `${r.queueFrom}–${r.queueTo}`)
      if (r.giftUnits != null) qs.set("gift", String(r.giftUnits))
      location.assign(`/success/?${qs}`)
      return
    }
    fail(r.message)
    resetTurnstile() // the token is single-use, spent or not
  } catch (err) {
    fail(err instanceof NotReadyError ? "ระบบจองยังไม่พร้อม" : "เชื่อมต่อไม่สำเร็จ กรุณาลองใหม่")
    resetTurnstile()
  } finally {
    submit.textContent = "ยืนยันการจอง"
    submit.disabled = !open
  }
})

window.addEventListener("pageshow", (e: PageTransitionEvent) => e.persisted && resetTurnstile())
showQty()
load()
