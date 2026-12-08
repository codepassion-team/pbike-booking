import { beforeAll, describe, expect, test } from "bun:test"
import { runInNewContext } from "node:vm"
import { COLORS, DEPOSIT, GIFT_LIMIT, MAX_UNITS } from "../src/lib/booking"

// eslint-disable-next-line @typescript-eslint/no-explicit-any
let g: any
beforeAll(async () => {
  const src = await Bun.file(new URL("./Code.gs", import.meta.url)).text()
  g = {}
  runInNewContext(
    src + "\nthis.__x = { COLORS, MAX_UNITS, DEPOSIT, GIFT_LIMIT, validateInput_, botGate_, unitsTaken_, queueFor_, closedReason_, safeCell_ };",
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
  nationalId: "1-1017-00230-70-8",
  qty: 2,
  colors: ["ขาว", "ดำ"],
  purchase: "ผ่อน",
  konlaKanPlus: "ใช้",
  acceptTerms: true,
  acceptPdpa: true,
  slip: img,
  idCard: img,
  requestId: "abcd1234-ef",
  ...o
})

describe("validateInput_", () => {
  test("ok, normalized", () => {
    expect(g.validateInput_(valid())).toMatchObject({ ok: true, name: "สมชาย ใจดี", phone: "0812345678", nationalId: "1101700230708", qty: 2 })
  })
  const bad: [string, object][] = [
    ["bad id checksum", { nationalId: "1101700230709" }],
    ["qty over max", { qty: 4, colors: ["ขาว", "ขาว", "ขาว", "ขาว"] }],
    ["colors count != qty", { colors: ["ขาว"] }],
    ["unknown color", { colors: ["ขาว", "ชมพู"] }],
    ["purchase", { purchase: "x" }],
    ["plus", { konlaKanPlus: "" }],
    ["terms", { acceptTerms: false }],
    ["pdpa", { acceptPdpa: "true" }],
    ["slip not image", { slip: "data:application/pdf;base64,AAAA" }],
    ["id card missing", { idCard: "" }],
    ["requestId", { requestId: "x" }]
  ]
  for (const [name, o] of bad) test(name, () => expect(g.validateInput_(valid(o)).error).toBe("invalid-input"))
})

describe("queue", () => {
  test("cancelled rows do not count", () => {
    expect(g.unitsTaken_([{ status: "รอตรวจสลิป", qty: 2 }, { status: "ยกเลิก", qty: 3 }, { status: "ยืนยันแล้ว", qty: 1 }])).toBe(3)
  })
  test("gift split at the limit", () => {
    expect(g.queueFor_(0, 1)).toEqual({ queueFrom: 1, queueTo: 1, giftUnits: 1 })
    expect(g.queueFor_(GIFT_LIMIT - 1, 3)).toEqual({ queueFrom: GIFT_LIMIT, queueTo: GIFT_LIMIT + 2, giftUnits: 1 })
    expect(g.queueFor_(GIFT_LIMIT + 5, 2).giftUnits).toBe(0)
  })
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
