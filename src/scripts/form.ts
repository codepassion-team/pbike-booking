import { DRAFT_KEY, NotReadyError, getStatus, type Draft } from "./api"
import { $, showFile, toJpeg } from "./ui"
import { MAX_UNITS, OTHER_MODELS, RZ5, isValidEmail, isValidName, isValidNationalId, isValidThaiPhone, normalizeNationalId, normalizePhone } from "../lib/booking"

const form = $<HTMLFormElement>("#booking-form")
const submit = $<HTMLButtonElement>("#submit")
const formError = $("#form-error")
const banner = $("#status-banner")
const retry = $<HTMLButtonElement>("#status-retry")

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

const isRz5 = () => new FormData(form).get("model") === RZ5

// Hidden inputs are disabled too, so FormData and the submit guard only see what is on screen.
function toggle(el: HTMLElement, on: boolean) {
  el.hidden = !on
  for (const i of el.querySelectorAll("input")) i.disabled = !on
}
function showPanels() {
  const n = qty()
  const rz5 = isRz5()
  for (const el of document.querySelectorAll<HTMLElement>("[data-unit]")) toggle(el, rz5 && Number(el.dataset.unit) <= n)
  toggle($("[data-model-panel='other']"), !rz5)
}

// RZ5 picks a colour chip per unit; any other model is typed in, one colour for every unit.
function vehicle(d: FormData) {
  const s = (k: string) => String(d.get(k) ?? "").trim()
  const n = qty()
  if (isRz5()) return { model: RZ5, colors: Array.from({ length: n }, (_, i) => s(`color-${i + 1}`)) }
  return { model: s("otherModel"), colors: Array.from({ length: n }, () => s("otherColor")) }
}

// Native <datalist> popups can't be sized to the field, so suggestions are our own listbox, still accepting free text.
function combo(input: HTMLInputElement, list: HTMLElement, items: () => string[]) {
  let active = -1
  const opts = () => Array.from(list.children) as HTMLElement[]
  const mark = (i: number) => {
    active = i
    opts().forEach((o, j) => o.setAttribute("aria-selected", String(j === i)))
    if (i < 0) return input.removeAttribute("aria-activedescendant")
    input.setAttribute("aria-activedescendant", opts()[i].id)
    opts()[i].scrollIntoView({ block: "nearest" })
  }
  const close = () => {
    list.hidden = true
    input.setAttribute("aria-expanded", "false")
    mark(-1)
  }
  // filter=false shows everything, so reopening a field that already holds a pick lists the other choices too.
  const show = (filter: boolean) => {
    const q = input.value.trim().toLowerCase()
    const shown = items().filter((v) => !filter || v.toLowerCase().includes(q))
    list.replaceChildren(
      ...shown.map((v, i) => {
        const li = document.createElement("li")
        li.id = `${list.id}-${i}`
        li.setAttribute("role", "option")
        li.textContent = v
        return li
      })
    )
    list.hidden = !shown.length
    input.setAttribute("aria-expanded", String(!!shown.length))
    mark(-1)
  }
  const pick = (v: string) => {
    input.value = v
    close()
    input.dispatchEvent(new Event("change", { bubbles: true }))
    input.dispatchEvent(new Event("input", { bubbles: true }))
  }
  input.addEventListener("focus", () => show(false))
  input.addEventListener("click", () => list.hidden && show(false))
  input.addEventListener("input", (e) => e.isTrusted && show(true))
  input.addEventListener("blur", close)
  input.addEventListener("keydown", (e) => {
    const n = opts().length
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault()
      if (list.hidden) return show(false)
      mark((active + (e.key === "ArrowDown" ? 1 : n - 1)) % n)
    } else if (e.key === "Enter" && !list.hidden && active >= 0) {
      e.preventDefault()
      pick(opts()[active].textContent!)
    } else if (e.key === "Escape") close()
  })
  // mousedown would blur the input and close the list before the click lands.
  list.addEventListener("mousedown", (e) => e.preventDefault())
  list.addEventListener("click", (e) => {
    e.preventDefault() // the list sits inside a <label>, whose activation would click the input and reopen it
    const li = (e.target as HTMLElement).closest("li")
    if (li) pick(li.textContent!)
  })
}
const field = (name: string) => form.elements.namedItem(name) as HTMLInputElement
combo(field("otherModel"), $("#model-list"), () => Object.keys(OTHER_MODELS))
combo(field("otherColor"), $("#color-list"), () => OTHER_MODELS[field("otherModel").value.trim()] ?? [])

async function load() {
  banner.hidden = true
  try {
    const s = await getStatus()
    open = s.open
    if (!s.open) showBanner("ปิดรับจองแล้ว")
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
  if (t.name === "qty" || t.name === "model") showPanels()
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
  const { model, colors } = vehicle(d)
  const idCard = d.get("idCard") as File | null
  if (!isValidName(s("name"))) return "กรุณากรอกชื่อ-นามสกุล"
  if (!isValidThaiPhone(s("phone"))) return "เบอร์โทรศัพท์ต้องเป็นตัวเลข 10 หลัก ขึ้นต้นด้วย 0"
  if (!isValidEmail(s("email"))) return "กรุณากรอกอีเมลให้ถูกต้อง"
  if (!isValidNationalId(s("nationalId"))) return "เลขบัตรประชาชนไม่ถูกต้อง กรุณาตรวจสอบอีกครั้ง"
  if (!idCard?.size) return "กรุณาแนบรูปบัตรประชาชน"
  if (!(n >= 1 && n <= MAX_UNITS)) return "จำนวนคันไม่ถูกต้อง"
  if (!model) return "กรุณากรอกชื่อรุ่นรถ"
  if (model !== RZ5 && !colors[0]) return "กรุณากรอกสีที่ต้องการ"
  if (colors.some((c) => !c)) return n > 1 ? "กรุณาเลือกสีให้ครบทุกคัน" : "กรุณาเลือกสีรถ"
  if (!s("purchase")) return "กรุณาเลือกซื้อสดหรือผ่อน"
  if (!s("konlaKanPlus")) return "กรุณาเลือกว่าจะใช้สิทธิ์คนละคัน Plus หรือไม่"
  if (!d.get("acceptTerms") || !d.get("acceptPdpa")) return "กรุณายอมรับเงื่อนไขและการเก็บข้อมูล"
  return ""
}
const hint = $("#submit-hint")
function syncSubmit() {
  const missing = problem(new FormData(form))
  submit.disabled = !open || !!missing
  hint.hidden = !open || !missing
  // A disabled button never fires submit, so the hint is the only place the reason can show.
  hint.textContent = missing
}

form.addEventListener("submit", async (e) => {
  e.preventDefault()
  formError.hidden = true
  const d = new FormData(form)
  const s = (k: string) => String(d.get(k) ?? "").trim()
  const missing = problem(d)
  if (missing) return fail(missing)
  const n = qty()
  const { model, colors } = vehicle(d)
  const idCard = d.get("idCard") as File

  submit.disabled = true
  const label = submit.querySelector("[data-label]")!
  const idle = label.textContent
  label.textContent = "กำลังเตรียมข้อมูล…"
  submit.setAttribute("aria-busy", "true")
  try {
    let idCardJpeg: string
    try {
      idCardJpeg = await toJpeg(idCard)
    } catch {
      return fail("อ่านไฟล์รูปไม่ได้ กรุณาแนบเป็นรูปภาพ (JPG หรือ PNG)")
    }
    // Fresh per submit (a bfcache Back must not reuse a booked id); step-2 retries reuse it via the draft.
    const draft: Draft = {
      requestId: crypto.randomUUID(),
      name: s("name"),
      phone: normalizePhone(s("phone")),
      email: s("email").toLowerCase(),
      nationalId: normalizeNationalId(s("nationalId")),
      qty: n,
      model,
      colors,
      purchase: s("purchase"),
      konlaKanPlus: s("konlaKanPlus"),
      acceptTerms: true,
      acceptPdpa: true,
      idCard: idCardJpeg
    }
    try {
      sessionStorage.setItem(DRAFT_KEY, JSON.stringify(draft))
    } catch {
      return fail("รูปบัตรใหญ่เกินไป กรุณาถ่าย/เลือกรูปใหม่")
    }
    location.assign("/pay/")
  } finally {
    label.textContent = idle
    submit.removeAttribute("aria-busy")
    syncSubmit()
  }
})

showPanels()
load()
