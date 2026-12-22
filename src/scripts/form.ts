import { DRAFT_KEY, NotReadyError, getStatus, type Draft } from "./api"
import { $, showFile, toJpeg } from "./ui"
import { OTHER_MODELS, RZ5, isValidEmail, isValidName, isValidNationalId, isValidThaiPhone, normalizeNationalId, normalizePhone } from "../lib/booking"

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
  }
}

form.addEventListener("change", (e) => {
  const t = e.target as HTMLInputElement
  if (t.name === "qty" || t.name === "model") showPanels()
  if (t.type === "file") showFile(t)
  refreshErrors(t.value ? [t.name] : []) // leaving a field that is filled in wrong says so there and then
})
form.addEventListener("input", () => refreshErrors())
retry.addEventListener("click", load)

// 1-2345-67890-12-3, the way the number is printed on the card.
const idInput = $<HTMLInputElement>("[data-id-format]")
idInput.addEventListener("input", () => {
  const d = normalizeNationalId(idInput.value).slice(0, 13)
  idInput.value = [d.slice(0, 1), d.slice(1, 5), d.slice(5, 10), d.slice(10, 12), d.slice(12)].filter(Boolean).join("-")
})

// Everything still missing or wrong, in the order of the page: [input name, message].
function problems(d: FormData): [string, string][] {
  const s = (k: string) => String(d.get(k) ?? "").trim()
  const { model, colors } = vehicle(d)
  const list: [string, string][] = []
  const need = (ok: unknown, name: string, msg: string) => ok || list.push([name, msg])
  const idLength = normalizeNationalId(s("nationalId")).length
  need(isValidName(s("name")), "name", "กรุณากรอกชื่อ-นามสกุล")
  need(isValidThaiPhone(s("phone")), "phone", s("phone") ? "เบอร์โทรศัพท์ไม่ถูกต้อง ต้องมี 10 หลัก เช่น 081-234-5678" : "กรุณากรอกเบอร์โทรศัพท์")
  need(isValidEmail(s("email")), "email", s("email") ? "อีเมลไม่ถูกต้อง ตัวอย่าง name@example.com" : "กรุณากรอกอีเมล")
  need(
    isValidNationalId(s("nationalId")),
    "nationalId",
    !idLength ? "กรุณากรอกเลขบัตรประชาชน" : idLength < 13 ? `เลขบัตรต้องมี 13 หลัก ตอนนี้มี ${idLength} หลัก` : "เลขบัตรประชาชนไม่ถูกต้อง กรุณาเทียบกับบัตรอีกครั้ง"
  )
  need((d.get("idCard") as File | null)?.size, "idCard", "กรุณาแนบรูปบัตรประชาชน")
  if (isRz5()) colors.forEach((c, i) => need(c, `color-${i + 1}`, "กรุณาเลือกสีรถ"))
  else {
    need(model, "otherModel", "กรุณาเลือกหรือพิมพ์ชื่อรุ่น")
    need(colors[0], "otherColor", "กรุณาเลือกหรือพิมพ์สีที่ต้องการ")
  }
  need(s("purchase"), "purchase", "กรุณาเลือกซื้อสดหรือผ่อน")
  need(s("konlaKanPlus"), "konlaKanPlus", "กรุณาเลือกว่าจะใช้สิทธิ์คนละคัน Plus หรือไม่")
  need(d.get("acceptTerms"), "acceptTerms", "กรุณาติ๊กยอมรับเงื่อนไข")
  need(d.get("acceptPdpa"), "acceptPdpa", "กรุณาติ๊กยินยอมให้เก็บข้อมูล")
  return list
}

const boxOf = (name: string) => form.querySelector<HTMLElement>(`[name="${name}"]`)!.closest<HTMLElement>(".drop, .check, .field")!
function showError(name: string, msg = "") {
  const box = boxOf(name)
  const id = `err-${name}`
  document.getElementById(id)?.remove()
  const target = box.getAttribute("role") === "radiogroup" ? box : field(name)
  target.toggleAttribute("aria-invalid", !!msg)
  if (!msg) return target.removeAttribute("aria-describedby")
  target.setAttribute("aria-invalid", "true")
  target.setAttribute("aria-describedby", id)
  const p = Object.assign(document.createElement("span"), { id, className: "err field-err", textContent: msg })
  if (box.classList.contains("field")) box.append(p)
  else box.after(p)
}

// Fields whose error is on screen. Typing never raises a new error, it only updates or clears these.
const flagged = new Set<string>()
function refreshErrors(flag: string[] = []) {
  const found = new Map(problems(new FormData(form)))
  for (const n of flag) if (found.has(n)) flagged.add(n)
  for (const n of flagged) {
    showError(n, found.get(n))
    if (!found.has(n)) flagged.delete(n)
  }
  if (!flagged.size) formError.hidden = true
}

form.addEventListener("submit", async (e) => {
  e.preventDefault()
  formError.hidden = true
  const d = new FormData(form)
  const s = (k: string) => String(d.get(k) ?? "").trim()
  const missing = problems(d)
  if (missing.length) {
    refreshErrors(missing.map(([name]) => name))
    fail("ยังกรอกไม่ครบหรือไม่ถูกต้อง ดูข้อความสีแดงในแต่ละช่อง")
    const first = missing[0][0]
    form.querySelector<HTMLElement>(`[name="${first}"]`)!.focus({ preventScroll: true })
    boxOf(first).scrollIntoView({ block: "center" })
    return
  }
  const n = qty()
  const { model, colors } = vehicle(d)
  const idCard = d.get("idCard") as File

  submit.disabled = true
  const label = submit.querySelector("[data-label]")!
  const idle = label.textContent
  label.textContent = "กำลังเตรียมข้อมูล…"
  submit.setAttribute("aria-busy", "true")
  try {
    if (!open) await load() // the status never loaded, or was still loading: ask again instead of leaving a dead button
    if (!open) return fail($("#status-msg").textContent!)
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
    submit.disabled = false
  }
})

showPanels()
submit.disabled = false
load()
