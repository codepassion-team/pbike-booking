import { beforeAll, describe, expect, test } from "bun:test"
import { runInNewContext } from "node:vm"
import { COLORS, DEPOSIT, GIFT_LIMIT, MAX_UNITS } from "../src/lib/booking"

// eslint-disable-next-line @typescript-eslint/no-explicit-any
let g: any
beforeAll(async () => {
  const src = await Bun.file(new URL("./Code.gs", import.meta.url)).text()
  g = {}
  runInNewContext(
    src + "\nthis.__x = { COLORS, MAX_UNITS, DEPOSIT, GIFT_LIMIT, validateBooking_, botGate_, unitsTaken_, queueOf_, publicView_, docView_, needsMail_, keyOk_, closedReason_, safeCell_, normalizePhone_, S };",
    g
  )
  g = g.__x
})

test("constants match src/lib/booking.ts", () => {
  expect(JSON.stringify(g.COLORS)).toBe(JSON.stringify(COLORS))
  expect([g.MAX_UNITS, g.DEPOSIT, g.GIFT_LIMIT]).toEqual([MAX_UNITS, DEPOSIT, GIFT_LIMIT])
})

const img = "data:image/jpeg;base64,/9j/4AAQ"
const valid = (o = {}) => ({
  name: " สมชาย ใจดี ",
  phone: "081-234 5678",
  email: " Somchai@Example.com ",
  nationalId: "1-1017-00230-70-8",
  qty: 1,
  colors: ["ดำ"],
  purchase: "ผ่อน",
  konlaKanPlus: "ใช้",
  acceptTerms: true,
  acceptPdpa: true,
  idCard: img,
  slip: img,
  requestId: "abcd1234-ef",
  ...o
})

describe("validateBooking_", () => {
  test("ok, normalized", () => {
    expect(g.validateBooking_(valid())).toMatchObject({ ok: true, name: "สมชาย ใจดี", phone: "0812345678", email: "somchai@example.com", nationalId: "1101700230708", qty: 1 })
  })
  test("no model field books RZ5 (page cached before the field)", () => expect(g.validateBooking_(valid()).model).toBe("RZ5"))
  test("other model takes a typed colour", () => {
    expect(g.validateBooking_(valid({ model: " Hannah ", colors: [" แดง "] }))).toMatchObject({ ok: true, model: "Hannah", colors: ["แดง"] })
  })
  const bad: [string, object][] = [
    ["email missing", { email: "" }],
    ["email malformed", { email: "somchai@example" }],
    ["bad id checksum", { nationalId: "1101700230709" }],
    ["qty over max", { qty: MAX_UNITS + 1, colors: Array(MAX_UNITS + 1).fill("ขาว") }],
    ["colors count != qty", { colors: [] }],
    ["unknown color", { colors: ["ชมพู"] }],
    ["other model without colour", { model: "Hannah", colors: [""] }],
    ["model too long", { model: "x".repeat(61), colors: ["แดง"] }],
    ["purchase", { purchase: "x" }],
    ["plus", { konlaKanPlus: "" }],
    ["terms", { acceptTerms: false }],
    ["pdpa", { acceptPdpa: "true" }],
    ["id card not image", { idCard: "data:application/pdf;base64,AAAA" }],
    ["id card missing", { idCard: "" }],
    ["slip missing", { slip: "" }],
    ["slip not image", { slip: "data:application/pdf;base64,AAAA" }],
    ["requestId", { requestId: "x" }]
  ]
  for (const [name, o] of bad) test(name, () => expect(g.validateBooking_(valid(o)).error).toBe("invalid-input"))
})

describe("queue (by slip time)", () => {
  test("other models hold no RZ5 queue place", () => {
    const rz5 = { status: g.S.review, qty: 1, slipAt: "2026-12-08T10:05:00Z", model: "RZ5" }
    const hannah = { status: g.S.review, qty: 1, slipAt: "2026-12-08T10:00:00Z", model: "Hannah" }
    const rows = [hannah, rz5]
    expect(g.unitsTaken_(rows)).toBe(1)
    expect(g.queueOf_(rows, hannah)).toBe(null)
    expect(g.queueOf_(rows, rz5)).toMatchObject({ queueFrom: 1 })
    expect(g.needsMail_({ ...hannah, email: "a@b.co", token: "t", emailedAt: "" })).toBe(true)
  })
  const r = (status: string, slipAt: string, qty = 1) => ({ status, slipAt, qty })
  test("only slipped, non-rejected, non-cancelled rows hold a place", () => {
    const rows = [r(g.S.review, ""), r(g.S.review, "2026-12-08T10:00:00Z"), r(g.S.bad, "2026-12-08T09:00:00Z"), r(g.S.cancelled, "2026-12-08T08:00:00Z"), r(g.S.ok, "2026-12-08T11:00:00Z")]
    expect(g.unitsTaken_(rows)).toBe(2)
  })
  test("ordered by slip time, not booking order", () => {
    const late = r(g.S.review, "2026-12-08T12:00:00Z")
    const early = r(g.S.ok, "2026-12-08T09:00:00Z")
    const rows = [late, r(g.S.review, ""), early]
    expect(g.queueOf_(rows, early)).toMatchObject({ queueFrom: 1, giftUnits: 1 })
    expect(g.queueOf_(rows, late)).toMatchObject({ queueFrom: 2, giftUnits: 1 })
    expect(g.queueOf_(rows, rows[1])).toBe(null)
  })
  test("no gift past the limit", () => {
    const rows = Array.from({ length: GIFT_LIMIT + 1 }, (_, i) => r(g.S.review, new Date(Date.UTC(2026, 11, 8, 0, 0, i)).toISOString()))
    expect(g.queueOf_(rows, rows[GIFT_LIMIT - 1]).giftUnits).toBe(1)
    expect(g.queueOf_(rows, rows[GIFT_LIMIT]).giftUnits).toBe(0)
  })
  test("public view hides personal data", () => {
    const row = { code: "RZ5-ABC123", status: g.S.review, amount: 1000, color: "ดำ", token: "t", slipAt: "", qty: 1, phone: "0812345678" }
    const v = g.publicView_([row], row)
    expect(v).toMatchObject({ bookingCode: "RZ5-ABC123", amount: 1000 })
    expect(v.phone).toBeUndefined()
    expect(v.queueFrom).toBeUndefined()
    expect(v.canPay).toBeUndefined()
  })
  test("document view only adds the owner's details, with the id masked", () => {
    const row = { code: "RZ5-ABC123", status: g.S.review, amount: 1000, color: "ดำ", token: "t", slipAt: "2026-12-08T10:00:00Z", qty: 1, name: "สมชาย", phone: "0812345678", email: "a@b.co", nationalId: "1101700230708" }
    expect(g.docView_([row], row)).toMatchObject({ name: "สมชาย", nationalId: "1-XXXX-XXXXX-70-8", queueFrom: 1 })
  })
  test("email is due once, after the slip, for booked-online rows", () => {
    const row = { status: g.S.review, slipAt: "2026-12-08T10:00:00Z", qty: 1, email: "a@b.co", token: "t", emailedAt: "" }
    expect(g.needsMail_(row)).toBe(true)
    expect(g.needsMail_({ ...row, emailedAt: "2026-12-08T10:02:00Z" })).toBe(false)
    expect(g.needsMail_({ ...row, slipAt: "" })).toBe(false)
    expect(g.needsMail_({ ...row, token: "" })).toBe(false)
  })
  test("n8n key: unset never matches", () => {
    expect(g.keyOk_("", "")).toBe(false)
    expect(g.keyOk_("k", "k")).toBe(true)
    expect(g.keyOk_("x", "k")).toBe(false)
  })
  test("phone read back from a number cell keeps its 0", () => expect(g.normalizePhone_(812345678)).toBe("0812345678"))
})

describe("closedReason_", () => {
  test("open without cutoff", () => expect(g.closedReason_({ now: 1, cutoff: NaN, closed: false })).toBe(null))
  test("cutoff", () => expect(g.closedReason_({ now: 10, cutoff: 5, closed: false })).toBe("cutoff"))
  test("manual close", () => expect(g.closedReason_({ now: 1, cutoff: NaN, closed: true })).toBe("closed"))
})

test("safeCell_ defuses formulas", () => {
  expect(g.safeCell_("=HYPERLINK(1)")).toBe("'=HYPERLINK(1)")
  expect(g.safeCell_("สมชาย")).toBe("สมชาย")
})

describe("botGate_", () => {
  const ok = { success: true, hostname: "x.workers.dev" }
  const body = { "cf-turnstile-response": "tok" }
  const gate = (b: object, secret: string | null, res: unknown) =>
    g.botGate_(b, secret, () => {
      if (res instanceof Error) throw res
      return res
    })
  test("honeypot, even without secret", () => {
    expect(gate({ website: "x" }, "s", ok).error).toBe("bot-honeypot")
    expect(gate({ website: "x" }, null, ok).error).toBe("bot-honeypot")
  })
  test("no secret -> fail-open", () => expect(gate({}, null, ok).ok).toBe(true))
  test("no token", () => expect(gate({}, "s", ok).error).toBe("bot-no-token"))
  test("expired", () => expect(gate(body, "s", { success: false, "error-codes": ["timeout-or-duplicate"] }).error).toBe("bot-token-expired"))
  test("bad hostname", () => expect(gate(body, "s", { success: true, hostname: "evil.com" }).error).toBe("bot-bad-hostname"))
  test("good", () => expect(gate(body, "s", ok).ok).toBe(true))
  test("fetch throws", () => expect(gate(body, "s", new Error("boom")).error).toBe("bot-verify-unavailable"))
})
