import { DRAFT_KEY, NotReadyError, book, getBooking, getStatus, type Booking, type Draft } from "./api"
import { $, docUrl, resetTurnstile, showFile, toJpeg } from "./ui"
import { DEPOSIT, RZ5, THANKS_GIFTS, THANKS_UNTIL, modelLabel } from "../lib/booking"

const token = new URLSearchParams(location.hash.slice(1)).get("t") ?? ""
const form = $<HTMLFormElement>("#pay-form")
const submit = $<HTMLButtonElement>("#submit")
const formError = $("#form-error")
const set = (k: string, v: string) => ($(`[data-f="${k}"]`).textContent = v)

// Which of the four track steps are done for each status; the next one is current.
const DONE: Record<Booking["status"], number> = { สลิปไม่ผ่าน: 1, รอตรวจสลิป: 2, ยืนยันแล้ว: 4, ยกเลิก: 0 }
const TITLE: Record<Booking["status"], string> = {
  สลิปไม่ผ่าน: "สลิปไม่ผ่านการตรวจ",
  รอตรวจสลิป: "ได้รับสลิปแล้ว",
  ยืนยันแล้ว: "ยืนยันการจองแล้ว",
  ยกเลิก: "การจองถูกยกเลิก"
}
const NOTE: Partial<Record<Booking["status"], string>> = {
  สลิปไม่ผ่าน: "สลิปตรวจไม่ผ่าน กรุณาติดต่อเจ้าหน้าที่ 063-832-3868",
  รอตรวจสลิป: "เจ้าหน้าที่จะตรวจสลิปและติดต่อกลับเพื่อยืนยันการจอง",
  ยืนยันแล้ว: "เจ้าหน้าที่จะติดต่อนัดทำสัญญาและรับรถ",
  ยกเลิก: "หากมีข้อสงสัย กรุณาติดต่อ 063-832-3868"
}

function render(b: Booking) {
  $("#loading").hidden = true
  $("#booking").hidden = false
  $("[data-title]").textContent = TITLE[b.status]
  set("code", b.bookingCode || "-")
  set("model", modelLabel(b.model))
  set("color", b.color)
  const chip = $("[data-f='status']")
  chip.textContent = b.status
  chip.dataset.status = b.status

  const done = DONE[b.status]
  document.querySelectorAll<HTMLElement>(".track li").forEach((li, i) => {
    li.dataset.state = b.status === "ยกเลิก" ? "todo" : i < done ? "done" : i === done ? "current" : "todo"
  })

  // Slip in and not rejected or cancelled: the booking is live and its document exists.
  const live = b.status === "รอตรวจสลิป" || b.status === "ยืนยันแล้ว"
  const queue = $("[data-queue]")
  // ponytail: the public view has no slipAt, so the line just disappears after the deadline; the document checks the real slip time.
  const thanks = live && b.model === RZ5 && Date.now() <= THANKS_UNTIL
  queue.hidden = !thanks && !(live && b.model !== RZ5)
  queue.textContent = thanks ? "ได้รับของแถมพิเศษ: " : "ของแถมตามโปรโมชั่นของรุ่น"
  if (thanks) THANKS_GIFTS.forEach((g, i) => queue.append(i ? " · " : "", Object.assign(document.createElement("span"), { className: "nw", textContent: g })))
  const note = $("[data-note]")
  note.textContent = NOTE[b.status] ?? ""
  note.hidden = !NOTE[b.status]
  note.dataset.tone = b.status === "สลิปไม่ผ่าน" ? "bad" : ""

  form.hidden = true
  const doc = $<HTMLAnchorElement>("#doc-link")
  doc.hidden = !live
  doc.href = docUrl(token)
  $("[data-amount]").textContent = b.amount.toLocaleString("th-TH")
}

function missing(msg?: string) {
  $("#loading").hidden = true
  $("#missing").hidden = false
  if (msg) $("[data-missing-msg]").textContent = msg
}

const readDraft = (): Draft | null => {
  try {
    return JSON.parse(sessionStorage.getItem(DRAFT_KEY) ?? "null")
  } catch {
    return null
  }
}
const draft = token ? null : readDraft()

// Step 2: nothing is booked yet. Show the amount to type in; the slip + draft go out in one POST.
function renderDraft(d: Draft) {
  $("#loading").hidden = true
  $("#booking").hidden = false
  $("[data-title]").textContent = "โอนเงินค่าจอง"
  document.querySelector<HTMLElement>(".ticket")!.hidden = true
  $("#keep").hidden = true
  form.hidden = false
  const amount = d.qty * DEPOSIT
  $("[data-amount]").textContent = amount.toLocaleString("th-TH")
  void warnIfClosed(d)
}

const key = (s: string) => s.toLowerCase().replace(/\s+/g, "")
const CLOSED_MODEL = "รุ่นนี้ปิดรับจองแล้ว หากโอนเงินแล้ว กรุณาติดต่อ 063-832-3868 พร้อมสลิป"
// The QR shows at once; if the model closed while the buyer was on step 1, say so before they pay. The server check is the final one,
// so any failure here is ignored.
async function warnIfClosed(d: Draft) {
  try {
    const m = (await getStatus()).models?.find((m) => [m.id, `${m.brand} ${m.model}`].some((n) => key(n) === key(d.model)))
    if (m && !m.open) {
      $("#booking").hidden = true
      missing(CLOSED_MODEL)
      $("#missing h1").textContent = "รุ่นนี้ปิดรับจองแล้ว"
    }
  } catch {
    // keep the form
  }
}

async function load() {
  if (!token) return draft ? renderDraft(draft) : missing()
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
  const botToken = String(d.get("cf-turnstile-response") ?? "")
  $("#bot-err").hidden = !!botToken
  if (!botToken) return

  submit.disabled = true
  const label = $("[data-label]", submit)
  label.textContent = "กำลังส่งการจอง…"
  submit.setAttribute("aria-busy", "true")
  try {
    let jpeg: string
    try {
      jpeg = await toJpeg(slip)
    } catch {
      return fail("อ่านไฟล์รูปไม่ได้ กรุณาแนบเป็นรูปภาพ (JPG หรือ PNG)")
    }
    const r = await book({ ...draft!, slip: jpeg, website: String(d.get("website") ?? ""), "cf-turnstile-response": botToken })
    if (r.ok) {
      sessionStorage.removeItem(DRAFT_KEY)
      location.replace(`/pay/#t=${r.token}`) // hash-only change: the hashchange handler reloads into the status view
      return
    }
    fail(r.message)
    resetTurnstile() // the token is single-use, spent or not
  } catch (err) {
    fail(err instanceof NotReadyError ? "ระบบจองยังไม่พร้อม" : "เชื่อมต่อไม่สำเร็จ กรุณาลองใหม่")
    resetTurnstile()
  } finally {
    label.textContent = "ยืนยันการจอง"
    submit.removeAttribute("aria-busy")
    submit.disabled = false
  }
})

// Back keeps the typed fields (bfcache); a fresh "/" would lose them and the ID photo.
$("#edit-link").addEventListener("click", (e) => {
  if (history.length > 1) {
    e.preventDefault()
    history.back()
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
