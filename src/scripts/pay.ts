import { NotReadyError, getBooking, sendSlip, type Booking } from "./api"
import { $, showFile, toJpeg } from "./ui"

const token = new URLSearchParams(location.hash.slice(1)).get("t") ?? ""
const form = $<HTMLFormElement>("#pay-form")
const submit = $<HTMLButtonElement>("#submit")
const formError = $("#form-error")
const set = (k: string, v: string) => ($(`[data-f="${k}"]`).textContent = v)

// Which of the four track steps are done for each status; the next one is current.
const DONE: Record<Booking["status"], number> = { รอโอนเงิน: 1, สลิปไม่ผ่าน: 1, รอตรวจสลิป: 2, ยืนยันแล้ว: 4, ยกเลิก: 0 }
const TITLE: Record<Booking["status"], string> = {
  รอโอนเงิน: "โอนเงินค่าจอง",
  สลิปไม่ผ่าน: "แนบสลิปใหม่",
  รอตรวจสลิป: "ได้รับสลิปแล้ว",
  ยืนยันแล้ว: "ยืนยันการจองแล้ว",
  ยกเลิก: "การจองถูกยกเลิก"
}
const NOTE: Partial<Record<Booking["status"], string>> = {
  สลิปไม่ผ่าน: "สลิปก่อนหน้าตรวจไม่ผ่าน กรุณาโอนให้ตรงยอดแล้วแนบสลิปใหม่ หรือติดต่อเจ้าหน้าที่",
  รอตรวจสลิป: "เจ้าหน้าที่จะตรวจสลิปและติดต่อกลับเพื่อยืนยันการจอง",
  ยืนยันแล้ว: "เจ้าหน้าที่จะติดต่อนัดทำสัญญาและรับรถ",
  ยกเลิก: "หากมีข้อสงสัย กรุณาติดต่อ 063-832-3868"
}

function render(b: Booking) {
  $("#loading").hidden = true
  $("#booking").hidden = false
  $("[data-title]").textContent = TITLE[b.status]
  set("code", b.bookingCode)
  set("color", b.color)
  const chip = $("[data-f='status']")
  chip.textContent = b.status
  chip.dataset.status = b.status

  const done = DONE[b.status]
  document.querySelectorAll<HTMLElement>(".track li").forEach((li, i) => {
    li.dataset.state = b.status === "ยกเลิก" ? "todo" : i < done ? "done" : i === done ? "current" : "todo"
  })

  const queue = $("[data-queue]")
  queue.hidden = !b.queueFrom
  if (b.queueFrom) {
    queue.innerHTML = ""
    queue.append("คิวที่ ", Object.assign(document.createElement("b"), { textContent: String(b.queueFrom) }))
    if (b.giftUnits != null) queue.append(b.giftUnits > 0 ? " · อยู่ใน 300 คันแรก ได้รับของแถม" : " · สิทธิ์ของแถม 300 คันแรกครบแล้ว")
  }
  const note = $("[data-note]")
  note.textContent = NOTE[b.status] ?? ""
  note.hidden = !NOTE[b.status]
  note.dataset.tone = b.status === "สลิปไม่ผ่าน" ? "bad" : ""

  form.hidden = !b.canPay
  // The document exists once the slip is in, which is exactly when the booking holds a queue place.
  const doc = $<HTMLAnchorElement>("#doc-link")
  doc.hidden = !b.queueFrom
  doc.href = `/doc/#t=${token}`
  $("[data-amount]").textContent = b.amount.toLocaleString("th-TH")
  for (const img of document.querySelectorAll<HTMLElement>("[data-qr]")) img.hidden = Number(img.dataset.qr) !== b.amount
}

function missing(msg?: string) {
  $("#loading").hidden = true
  $("#missing").hidden = false
  if (msg) $("[data-missing-msg]").textContent = msg
}

async function load() {
  if (!token) return missing()
  try {
    const r = await getBooking(token)
    if (r.ok) render(r)
    else missing(r.message)
  } catch (e) {
    missing(e instanceof NotReadyError ? "ระบบยังไม่พร้อม" : "เชื่อมต่อไม่สำเร็จ กรุณาโหลดหน้าใหม่")
  }
}

form.addEventListener("change", (e) => {
  const t = e.target as HTMLInputElement
  if (t.type === "file") showFile(t)
})

form.addEventListener("submit", async (e) => {
  e.preventDefault()
  formError.hidden = true
  const d = new FormData(form)
  const slip = d.get("slip") as File | null
  const fail = (m: string) => {
    formError.textContent = m
    formError.hidden = false
  }
  if (!slip?.size) return fail("กรุณาแนบรูปสลิปการโอน")

  submit.disabled = true
  const label = $("[data-label]", submit)
  label.textContent = "กำลังส่งสลิป…"
  submit.setAttribute("aria-busy", "true")
  try {
    let jpeg: string
    try {
      jpeg = await toJpeg(slip)
    } catch {
      return fail("อ่านไฟล์รูปไม่ได้ กรุณาแนบเป็นรูปภาพ (JPG หรือ PNG)")
    }
    const r = await sendSlip(token, jpeg, String(d.get("website") ?? ""))
    if (r.ok) {
      render(r)
      scrollTo({ top: 0, behavior: "smooth" })
    } else fail(r.message)
  } catch {
    fail("เชื่อมต่อไม่สำเร็จ กรุณาลองใหม่")
  } finally {
    label.textContent = "ส่งสลิป"
    submit.removeAttribute("aria-busy")
    submit.disabled = false
  }
})

$("#copy-link").addEventListener("click", async (e) => {
  const btn = e.currentTarget as HTMLButtonElement
  try {
    await navigator.clipboard.writeText(location.href)
    btn.textContent = "คัดลอกแล้ว"
  } catch {
    // Clipboard blocked (some in-app browsers): show the link so it can be copied by hand.
    prompt("คัดลอกลิงก์นี้", location.href)
  }
})

window.addEventListener("hashchange", () => location.reload())
load()
