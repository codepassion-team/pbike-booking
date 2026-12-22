import { DRAFT_KEY, NotReadyError, getStatus, type Draft, type Model, type Texts } from "./api"
import { $, showFile, toJpeg } from "./ui"
import {
  COLORS, COLOR_NAMES, RZ5, SCHEME, forBuyer, isValidEmail, isValidName, isValidNationalId, isValidThaiPhone, normalizeNationalId, normalizePhone, priceLines, priceNote
} from "../lib/booking"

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

const field = <T extends HTMLElement = HTMLInputElement>(name: string) => form.elements.namedItem(name) as T
const brandSel = field<HTMLSelectElement>("brand")
const modelSel = field<HTMLSelectElement>("modelId")
const OTHER = "__other__"
const catNote = $("[data-catalogue-note]")
// First paint, and the fallback when the catalogue cannot load.
const BUILT_IN: Model[] = [{ id: RZ5, brand: "DECO", model: "RZ5", colors: [...COLORS], gift: "", link: "", open: true }]
let models: Model[] = BUILT_IN

const typed = () => brandSel.value === OTHER
const current = () => (typed() ? undefined : models.find((m) => m.id === modelSel.value))
const plus = () => String(new FormData(form).get("konlaKanPlus") ?? "")
// A listed model with colours gets chips; any other case types the colour.
const hasChips = () => !!current()?.colors.length
const typesColor = () => typed() || (!!current() && !hasChips()) || !!form.querySelector(`[data-unit] input[value="${OTHER}"]:checked`)

// Hidden inputs are disabled too, so FormData and the submit guard only see what is on screen.
function toggle(el: HTMLElement, on: boolean) {
  el.hidden = !on
  for (const i of el.querySelectorAll("input, select")) (i as HTMLInputElement).disabled = !on
}
function showPanels() {
  const n = qty()
  toggle($("[data-panel='listed']"), !typed())
  toggle($("[data-panel='typed-model']"), typed())
  toggle($("[data-panel='typed-color']"), typesColor())
  for (const el of document.querySelectorAll<HTMLElement>("[data-unit]")) toggle(el, hasChips() && Number(el.dataset.unit) <= n)
}

// A chip per listed colour; the paint circle and English name only for RZ5's official colours, others are text only.
// Other models' colour lists are not confirmed by the dealer, so they end with a chip that opens the typed colour.
function fillColors(keep = "") {
  const rz5 = current()?.id === RZ5
  const colors = current()?.colors ?? []
  for (const box of document.querySelectorAll<HTMLElement>("[data-unit] .swatches")) {
    const unit = Number((box.closest("[data-unit]") as HTMLElement).dataset.unit)
    box.replaceChildren(
      ...(rz5 || !colors.length ? colors : [...colors, OTHER]).map((c) => {
        const official = rz5 && c in COLOR_NAMES ? COLOR_NAMES[c as keyof typeof COLOR_NAMES] : undefined
        const label = document.createElement("label")
        label.className = "swatch"
        const input = Object.assign(document.createElement("input"), { type: "radio", name: `color-${unit}`, value: c, checked: unit === 1 && c === keep })
        const span = document.createElement("span")
        if (official) {
          const dot = document.createElement("i")
          dot.style.setProperty("--chip", official.hex)
          span.append(dot, Object.assign(document.createElement("b"), { textContent: official.en }), Object.assign(document.createElement("small"), { textContent: c }))
        } else span.append(Object.assign(document.createElement("b"), { textContent: c === OTHER ? "สีอื่น (พิมพ์เอง)" : c }))
        label.append(input, span)
        return label
      })
    )
  }
}
const option = (text: string, value: string) => Object.assign(document.createElement("option"), { textContent: text, value })
function fillModels(want: string) {
  const list = models.filter((m) => m.brand === brandSel.value)
  modelSel.replaceChildren(...list.map((m) => option(m.model, m.id)))
  modelSel.value = list.some((m) => m.id === want) ? want : (list[0]?.id ?? "")
}
function fillBrands(want: string) {
  const brands = [...new Set(models.map((m) => m.brand))]
  brandSel.replaceChildren(...brands.map((b) => option(b, b)), option("ยี่ห้อ/รุ่นอื่น (กรอกเอง)", OTHER))
  brandSel.value = [...brands, OTHER].includes(want) ? want : (brands[0] ?? OTHER)
}
const chosenColor = () => String(new FormData(form).get("color-1") ?? "")

// Swap in the open models of the Sheet, keeping the buyer's brand, model and colour where they are still offered.
function setModels(list: Model[]) {
  const was = { brand: brandSel.value, model: modelSel.value, color: chosenColor() }
  models = list.filter((m) => m.open)
  fillBrands(was.brand)
  fillModels(was.model)
  fillColors(was.color)
  showModel()
}
function showModel() {
  const m = current()
  const link = $("[data-model-link]")
  link.hidden = !m?.link.startsWith("https://")
  if (!link.hidden) $<HTMLAnchorElement>("a", link).href = m!.link
  $("[data-gift]").hidden = !m?.gift
  $("[data-gift-text]").textContent = m?.gift ?? ""
  showPanels()
  showQuote()
}
// List price alone until a choice is made; the deductions appear only for a buyer who uses the subsidy.
function showQuote() {
  const m = current()
  const p = m && forBuyer(m, plus())
  const box = $("[data-quote]")
  box.hidden = !p
  if (!p) return
  $("[data-quote-rows]").replaceChildren(
    ...priceLines(p).map((l) => {
      const tr = document.createElement("tr")
      if (l.net) tr.dataset.net = ""
      tr.append(Object.assign(document.createElement("th"), { textContent: l.label }), Object.assign(document.createElement("td"), { textContent: l.baht + " บาท" }))
      return tr
    })
  )
  $("[data-quote-notes]").replaceChildren(...priceNote(m.brand, p).map((n) => Object.assign(document.createElement("span"), { textContent: n })))
}
function showTexts(t?: Texts) {
  for (const k of ["docs", "steps"] as const) {
    const box = $(`[data-text="${k}"]`)
    box.hidden = !t?.[k]
    $("p", box).textContent = t?.[k] ?? ""
  }
}

// Listed models send the sheet's id; the typed option sends what was typed. Colours: a chip per unit, or one typed colour for every unit.
function vehicle(d: FormData) {
  const s = (k: string) => String(d.get(k) ?? "").trim()
  const n = qty()
  const chips = hasChips() && !typesColor()
  return {
    model: typed() ? s("otherModel") : (current()?.id ?? ""),
    chips,
    colors: Array.from({ length: n }, (_, i) => (chips ? s(`color-${i + 1}`) : s("otherColor")))
  }
}

async function load() {
  banner.hidden = true
  catNote.textContent = "กำลังโหลดรายชื่อรุ่น…"
  try {
    const s = await getStatus()
    open = s.open
    if (!s.open) showBanner("ปิดรับจองแล้ว")
    if (s.models) {
      setModels(s.models)
      catNote.textContent = ""
    } else catNote.textContent = "โหลดรายชื่อรุ่นไม่ได้ เลือก “ยี่ห้อ/รุ่นอื่น” แล้วพิมพ์ชื่อรุ่นได้" // old Code.gs or a broken tab: the built-in list stays
    showTexts(s.texts)
  } catch (e) {
    open = false
    catNote.textContent = ""
    if (e instanceof NotReadyError) showBanner("ระบบจองยังไม่พร้อม")
    else showBanner("โหลดข้อมูลไม่สำเร็จ กรุณาลองใหม่", true)
  }
}

form.addEventListener("change", (e) => {
  const t = e.target as HTMLInputElement
  if (t.name === "brand") {
    fillModels("")
    fillColors()
    showModel()
  } else if (t.name === "modelId") {
    fillColors()
    showModel()
  } else if (t.name === "qty" || t.name.startsWith("color-")) showPanels()
  else if (t.name === "konlaKanPlus") showQuote()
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
  const { model, colors, chips } = vehicle(d)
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
  need(model, typed() ? "otherModel" : "modelId", typed() ? "กรุณาพิมพ์ชื่อรุ่น" : "กรุณาเลือกรุ่น")
  if (chips) colors.forEach((c, i) => need(c, `color-${i + 1}`, "กรุณาเลือกสีรถ"))
  else need(colors[0], "otherColor", "กรุณาพิมพ์สีที่ต้องการ")
  need(s("purchase"), "purchase", "กรุณาเลือกซื้อสดหรือผ่อน")
  need(s("konlaKanPlus"), "konlaKanPlus", `กรุณาเลือกว่าจะใช้สิทธิ์${SCHEME}หรือไม่`)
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

// Marks every field that needs work and moves to the first one.
function valid(): boolean {
  const missing = problems(new FormData(form))
  if (!missing.length) return true
  refreshErrors(missing.map(([name]) => name))
  fail("ยังกรอกไม่ครบหรือไม่ถูกต้อง ดูข้อความสีแดงในแต่ละช่อง")
  const first = missing[0][0]
  form.querySelector<HTMLElement>(`[name="${first}"]`)!.focus({ preventScroll: true })
  boxOf(first).scrollIntoView({ block: "center" })
  return false
}

form.addEventListener("submit", async (e) => {
  e.preventDefault()
  formError.hidden = true
  if (!valid()) return

  submit.disabled = true
  const label = submit.querySelector("[data-label]")!
  const idle = label.textContent
  label.textContent = "กำลังเตรียมข้อมูล…"
  submit.setAttribute("aria-busy", "true")
  try {
    if (!open) await load() // the status never loaded, or was still loading: ask again instead of leaving a dead button
    if (!open) return fail($("#status-msg").textContent!)
    if (!valid()) return // that load may have swapped the models under the buyer's choice
    const d = new FormData(form)
    const s = (k: string) => String(d.get(k) ?? "").trim()
    const n = qty()
    const { model, colors } = vehicle(d)
    let idCardJpeg: string
    try {
      idCardJpeg = await toJpeg(d.get("idCard") as File)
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

setModels(BUILT_IN) // fills the selects and chips from the built-in RZ5 until the sheet answers
submit.disabled = false
load()
