// Small DOM helpers shared by the booking and payment pages.

export const $ = <T extends HTMLElement>(sel: string, root: ParentNode = document) => root.querySelector<T>(sel)!

// LINE's in-app browser ignores print() and downloads; LINE opens any URL carrying ?openExternalBrowser=1 in the phone's own browser.
export const inLine = /\bLine\//i.test(navigator.userAgent)
export const docUrl = (token: string) => `/doc/${inLine ? "?openExternalBrowser=1" : ""}#t=${token}`

export const resetTurnstile = () => window.turnstile?.reset("#ts-form")

// Show which photo was picked, so a wrong file is caught before sending.
export function showFile(input: HTMLInputElement) {
  const box = input.closest(".drop")!
  const file = input.files?.[0]
  const thumb = $(".drop__thumb", box)
  const note = $("[data-file]", box)
  note.dataset.default ??= note.textContent ?? ""
  box.classList.toggle("is-set", !!file)
  note.textContent = file ? file.name : note.dataset.default
  thumb.hidden = !file
  if (file) thumb.style.backgroundImage = `url("${URL.createObjectURL(file)}")`
}

// Phone photos are 3–10 MB; shrink to a readable JPEG so the upload is fast and fits Apps Script.
export async function toJpeg(file: File, max = 1600): Promise<string> {
  const bmp = await createImageBitmap(file)
  const scale = Math.min(1, max / Math.max(bmp.width, bmp.height))
  const canvas = document.createElement("canvas")
  canvas.width = Math.round(bmp.width * scale)
  canvas.height = Math.round(bmp.height * scale)
  canvas.getContext("2d")!.drawImage(bmp, 0, 0, canvas.width, canvas.height)
  return canvas.toDataURL("image/jpeg", 0.82)
}
