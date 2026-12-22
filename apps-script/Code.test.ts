import { beforeAll, describe, expect, test } from "bun:test"
import { runInNewContext } from "node:vm"
import { COLORS, DEPOSIT, GIFT_LIMIT, MAX_UNITS } from "../src/lib/booking"

// eslint-disable-next-line @typescript-eslint/no-explicit-any
let g: any
// eslint-disable-next-line @typescript-eslint/no-explicit-any
let ctx: any
beforeAll(async () => {
  const src = await Bun.file(new URL("./Code.gs", import.meta.url)).text()
  ctx = {}
  runInNewContext(
    src +
      "\nthis.__x = { COLORS, MAX_UNITS, DEPOSIT, GIFT_LIMIT, MAX_PRINT, validateBooking_, botGate_, unitsTaken_, queueOf_, publicView_, docView_, needsMail_, keyOk_, closedReason_, safeCell_, normalizePhone_, S, nextDocNo_, dayKey_, docKey_, issuePlan_, selectForPrint_, setupDoc_, sidebarHtml_ };",
    ctx
  )
  g = ctx.__x
  Object.assign(g, {
    book_: (b: unknown) => ctx.book_(b),
    doGet: (e: unknown) => ctx.doGet(e),
    doPost: (e: unknown) => ctx.doPost(e),
    print_: (b: unknown) => ctx.print_(b),
    printJob: (r: unknown) => ctx.printJob(r)
  })
})

// Fake Apps Script world: a grid sheet plus the services Code.gs calls.
const COLS = { bookedAt: 1, code: 2, status: 3, name: 4, phone: 5, email: 6, nationalId: 7, qty: 8, color: 9, purchase: 10, plus: 11, amount: 12, slipAt: 14, emailedAt: 17, requestId: 18, token: 19, model: 22, docNo: 23 }
const WIDTH = 24
const sheetRow = (o: Record<string, unknown>) => {
  const r: unknown[] = Array(WIDTH).fill("")
  for (const [k, v] of Object.entries(o)) r[COLS[k as keyof typeof COLS] - 1] = v
  return r
}
function fakeSheet(rows: unknown[][] = []) {
  const data: unknown[][] = [Array(WIDTH).fill(""), ...rows]
  data[0][21] = "รุ่น"
  const cell = (r: number, c: number) => data[r - 1]?.[c - 1] ?? ""
  const sheet = {
    data,
    inserted: 0,
    maxCols: WIDTH,
    log: [] as string[],
    onLock: () => {},
    getMaxColumns: () => sheet.maxCols,
    maxRows: 1000,
    getMaxRows: () => sheet.maxRows,
    insertRowsAfter: (_row: number, n: number) => (sheet.maxRows += n),
    getRangeList: (cells: string[]) => ({
      setValue: (v: unknown) =>
        cells.forEach((a) => {
          sheet.log.push("mute " + a)
          data[Number(a.slice(1)) - 1][16] = v
        })
    }),
    getLastRow: () => data.length,
    insertColumnsAfter: (_col: number, n: number) => ((sheet.inserted++, (sheet.maxCols += n))),
    getRange(r: number, c: number, nr = 1, nc = 1) {
      if (c > sheet.maxCols) throw new Error("column out of range")
      if (r > sheet.maxRows) throw new Error("row out of range")
      const range = {
        getValues: () => Array.from({ length: nr }, (_, i) => Array.from({ length: nc }, (_, j) => cell(r + i, c + j))),
        getValue: () => cell(r, c),
        setValues(v: unknown[][]) {
          if (c === COLS.token) sheet.log.push("token write")
          v.forEach((row, i) =>
            row.forEach((x, j) => {
              while (data.length < r + i) data.push(Array(WIDTH).fill(""))
              data[r + i - 1][c + j - 1] = x
            })
          )
          return range
        },
        setValue: (v: unknown) => range.setValues([[v]]),
        setFontWeight: () => range,
        setFormula: (f: string) => range.setValues([[f]])
      }
      return range
    }
  }
  return sheet
}
const folder = { getFoldersByName: () => ({ hasNext: () => true, next: () => folder }), createFile: () => ({ getUrl: () => "https://drive/x" }) }
function env(sheet: ReturnType<typeof fakeSheet>, initial: Record<string, string> = { DOC_COLUMNS: "1" }) {
  const props = new Map(Object.entries(initial))
  const cache = new Map<string, string>()
  let locked = false
  Object.assign(ctx, {
    SpreadsheetApp: {
      getActiveSpreadsheet: () => ({
        getSheetByName: () => {
          if (locked) throw new Error("getSheet_ while holding the lock")
          return sheet
        }
      }),
      flush: () => sheet.log.push("flush"),
      getUi: () => ({ alert: (m: string) => sheet.log.push("alert " + m) })
    },
    PropertiesService: { getScriptProperties: () => ({ getProperty: (k: string) => props.get(k) ?? null, setProperty: (k: string, v: string) => void props.set(k, v) }) },
    CacheService: { getScriptCache: () => ({ get: (k: string) => cache.get(k) ?? null, put: (k: string, v: string) => void cache.set(k, v) }) },
    LockService: {
      getScriptLock: () => ({
        waitLock: () => {
          locked = true
          sheet.onLock()
        },
        releaseLock: () => (locked = false)
      })
    },
    Utilities: { getUuid: () => crypto.randomUUID(), newBlob: () => ({}), base64Decode: () => [] },
    ContentService: { createTextOutput: (t: string) => ({ setMimeType: () => ({ getContent: () => t }) }), MimeType: { JSON: "json" } },
    DriveApp: { getFolderById: () => folder }
  })
  props.set("FOLDER_ID", "f")
  return { props, cache }
}
const prefix = (d = new Date()) => {
  const t = new Date(d.getTime() + 7 * 3600e3)
  return `PB-${String(t.getUTCFullYear() + 543).slice(2)}${String(t.getUTCMonth() + 1).padStart(2, "0")}-`
}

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
    expect(g.needsMail_({ ...hannah, email: "a@b.co", token: "t", requestId: "r1", emailedAt: "" })).toBe(true)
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
    const row = { status: g.S.review, slipAt: "2026-12-08T10:00:00Z", qty: 1, email: "a@b.co", token: "t", requestId: "r1", emailedAt: "" }
    expect(g.needsMail_(row)).toBe(true)
    expect(g.needsMail_({ ...row, requestId: "" })).toBe(false) // typed in by staff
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

const ST = { review: "รอตรวจสลิป", bad: "สลิปไม่ผ่าน", cancelled: "ยกเลิก" }

describe("nextDocNo_", () => {
  const at = (iso: string) => new Date(iso)
  test("first of the month", () => expect(g.nextDocNo_([], at("2026-12-22T03:00:00Z"))).toBe("PB-6912-0001"))
  test("continues the highest of this month, ignores other months and junk", () => {
    expect(g.nextDocNo_(["PB-6912-0003", "PB-6912-0011", "PB-6911-0099", "", "xyz", "RZ5-ABC123"], at("2026-12-22T03:00:00Z"))).toBe("PB-6912-0012")
  })
  test("Bangkok month edge", () => {
    expect(g.nextDocNo_([], at("2026-12-31T16:59:59Z"))).toBe("PB-6912-0001")
    expect(g.nextDocNo_(["PB-6912-0004"], at("2026-12-31T17:00:00Z"))).toBe("PB-7001-0001")
  })
  test("LAST_DOC_NO passed in as used keeps a deleted newest number from coming back", () => {
    expect(g.nextDocNo_(["PB-6912-0002", "PB-6912-0005"], at("2026-12-22T03:00:00Z"))).toBe("PB-6912-0006")
  })
  test("keeps growing past 9999", () => expect(g.nextDocNo_(["PB-6912-9999"], at("2026-12-22T03:00:00Z"))).toBe("PB-6912-10000"))
})

describe("dayKey_ / docKey_", () => {
  test("Bangkok calendar day", () => {
    expect(g.dayKey_("2026-12-31T16:59:59Z")).toBe("2026-12-31")
    expect(g.dayKey_(new Date("2026-12-31T17:00:00Z"))).toBe("2027-01-01")
    expect(g.dayKey_("")).toBe("")
    expect(g.dayKey_("nope")).toBe("")
  })
  test("docKey_ sorts across the 4-digit boundary", () => {
    expect(g.docKey_("PB-6912-9999")).toBeLessThan(g.docKey_("PB-6912-10000"))
    expect(g.docKey_("PB-6911-0100")).toBeLessThan(g.docKey_("PB-6912-0001"))
    expect(g.docKey_("RZ5-ABC123")).toBe(null)
  })
})

describe("issuePlan_", () => {
  const now = new Date("2026-12-22T03:00:00Z")
  const base = { status: ST.review, name: "ก", slipAt: "2026-12-08T10:00:00Z", email: "a@b.co", docNo: "", token: "", requestId: "", emailedAt: "" }
  let n = 0
  const newToken = () => "tok" + ++n
  const plan = (rows: object[], last = "") => g.issuePlan_(rows.map((r, i) => ({ row: i + 2, ...base, ...r })), last, now, newToken)
  test("old online row gets a number only", () => {
    const p = plan([{ requestId: "r1", token: "t1", emailedAt: "2026-12-09" }])
    expect(p.changes).toEqual([{ row: 2, docNo: "PB-6912-0001", token: "", mute: false }])
  })
  test("staff row gets number, token and the no-mail mark", () => {
    const p = plan([{}])
    expect(p.changes[0]).toMatchObject({ row: 2, docNo: "PB-6912-0001", mute: true })
    expect(p.changes[0].token).toStartWith("tok")
  })
  test("staff row already mailed by hand is not re-marked", () => {
    expect(plan([{ emailedAt: "ส่งแล้ว" }]).changes[0].mute).toBe(false)
  })
  test("skips cancelled, rejected, no slip, no name, and counts them", () => {
    const p = plan([{ status: ST.cancelled }, { status: ST.bad }, { slipAt: "" }, { name: "" }, {}])
    expect(p.changes.map((c: { row: number }) => c.row)).toEqual([6])
    expect(p.skipped).toBe(4)
  })
  test("a second run changes nothing", () => {
    const first = plan([{}, {}])
    const rows = first.changes.map((c: { docNo: string; token: string }) => ({ docNo: c.docNo, token: c.token, emailedAt: "ไม่ส่ง" }))
    expect(plan(rows).changes).toEqual([])
  })
  test("numbers are unique and continue after LAST_DOC_NO and existing rows", () => {
    const p = plan([{ docNo: "PB-6912-0002", token: "t" }, {}, {}], "PB-6912-0007")
    expect(p.changes.map((c: { docNo: string }) => c.docNo)).toEqual(["PB-6912-0008", "PB-6912-0009"])
    expect(p.last).toBe("PB-6912-0009")
  })
})

describe("selectForPrint_", () => {
  const row = (i: number, o: object = {}) => ({
    row: i + 1, code: "RZ5-A0000" + i, status: ST.review, name: "ก", slipAt: "2026-12-10T10:00:00Z", bookedAt: "2026-12-10T10:00:00Z",
    token: "t" + i, docNo: "PB-6912-000" + i, ...o
  })
  const rows = [row(1), row(2, { bookedAt: "2026-12-11T02:00:00Z" }), row(3, { status: ST.cancelled }), row(4, { token: "" }), row(5, { bookedAt: "", slipAt: "2026-12-12T10:00:00Z", docNo: "" })]
  const sel = (req: object, r = rows) => g.selectForPrint_(r, req)
  test("by date, inclusive, Bangkok day edges, slipAt when bookedAt is blank", () => {
    const edge = [row(1, { bookedAt: "2026-12-10T16:59:59Z" }), row(2, { bookedAt: "2026-12-10T17:00:00Z" })]
    expect(sel({ by: "date", from: "2026-12-10", to: "2026-12-10" }, edge).tokens).toEqual(["t1"])
    expect(sel({ by: "date", from: "2026-12-11", to: "2026-12-11" }, edge).tokens).toEqual(["t2"])
    expect(sel({ by: "date", from: "2026-12-12", to: "2026-12-12" }).tokens).toEqual(["t5"])
  })
  test("by date excludes cancelled and token-less rows, counted as skipped", () => {
    const s = sel({ by: "date", from: "2026-12-10", to: "2026-12-12" })
    expect(s.tokens).toEqual(["t1", "t2", "t5"])
    expect(s.skipped).toBe(2)
  })
  test("by number range", () => {
    expect(sel({ by: "number", from: "PB-6912-0001", to: "PB-6912-0002" }).tokens).toEqual(["t1", "t2"])
  })
  test("by list mixes numbers and codes, reports unknown", () => {
    const s = sel({ by: "list", text: "pb-6912-0002, rz5-a00001\nZZZ-1" })
    expect(s.tokens).toEqual(["t1", "t2"])
    expect(s.notFound).toEqual(["ZZZ-1"])
  })
  test("by rows", () => expect(sel({ by: "rows", rows: [3, 99, 2] }).tokens).toEqual(["t1", "t2"]))
  test("errors: reversed, malformed, empty, too many", () => {
    expect(sel({ by: "date", from: "2026-12-12", to: "2026-12-10" }).error).toBeTruthy()
    expect(sel({ by: "date", from: "", to: "2026-12-10" }).error).toBeTruthy()
    expect(sel({ by: "number", from: "PB-6912-0002", to: "PB-6912-0001" }).error).toBeTruthy()
    expect(sel({ by: "number", from: "x", to: "y" }).error).toBeTruthy()
    expect(sel({ by: "date", from: "2030-01-01", to: "2030-01-02" }).error).toBeTruthy()
    expect(sel({ by: "list", text: "  " }).error).toBeTruthy()
    expect(sel({ by: "nope" }).error).toBeTruthy()
    const many = Array.from({ length: g.MAX_PRINT + 1 }, (_, i) => row(i + 1, { token: "t" + i }))
    expect(sel({ by: "date", from: "2026-12-10", to: "2026-12-10" }, many).error).toContain("1000")
  })
})

describe("views", () => {
  const row = { code: "RZ5-ABC123", status: ST.review, amount: 1000, color: "ดำ", token: "t", slipAt: "2026-12-08T10:00:00Z", qty: 1, name: "สมชาย", phone: "0812345678", email: "a@b.co", nationalId: "1101700230708", docNo: "PB-6912-0001" }
  test("public view has no running number; document view has it", () => {
    expect(g.publicView_([row], row).docNo).toBeUndefined()
    expect(g.docView_([row], row).docNo).toBe("PB-6912-0001")
  })
  test("staff-typed ids: dashed is masked, anything else is not shown", () => {
    expect(g.docView_([row], { ...row, nationalId: "1-1017-00230-70-8" }).nationalId).toBe("1-XXXX-XXXXX-70-8")
    expect(g.docView_([row], { ...row, nationalId: "" }).nationalId).toBe("-")
    expect(g.docView_([row], { ...row, nationalId: "12345" }).nationalId).toBe("-")
  })
  test("staff-typed amount and qty never become NaN", () => {
    const v = g.docView_([row], { ...row, amount: "", qty: "abc" })
    expect([v.amount, v.qty]).toEqual([0, 0])
  })
})

describe("sheet I/O", () => {
  const online = (o: object = {}) => sheetRow({ bookedAt: "2026-12-10T10:00:00Z", code: "RZ5-ABC123", status: ST.review, name: "สมชาย", phone: "0812345678", email: "a@b.co", nationalId: "1101700230708", qty: 1, color: "ดำ", amount: 1000, slipAt: "2026-12-10T10:00:00Z", requestId: "req-1", token: "tok-1", model: "RZ5", ...o })
  test("a looked-up number or code with the right phone does not open a booking by number", () => {
    env(fakeSheet([online({ docNo: "PB-6912-0001" })]))
    const out = JSON.parse(ctx.doGet({ parameter: { code: "PB-6912-0001", phone: "0812345678" } }).getContent())
    expect(out.error).toBe("not-found")
    expect(JSON.parse(ctx.doGet({ parameter: { t: "PB-6912-0001" } }).getContent()).error).toBe("not-found")
  })
  test("book_ still saves when the grid has no blank row left", () => {
    const sheet = fakeSheet([online()])
    sheet.maxRows = 2
    env(sheet)
    expect(ctx.book_({ ...valid(), requestId: "full-grid-1" }).ok).toBe(true)
    expect(sheet.data[2][17]).toBe("full-grid-1")
  })
  test("book_ numbers from rows read inside the lock and writes W on the same row as A..S", () => {
    const sheet = fakeSheet([online()])
    const { props } = env(sheet)
    const p = prefix()
    sheet.onLock = () => sheet.data.push(online({ requestId: "req-2", token: "tok-2", docNo: p + "0007" })) // a booking that landed while we waited
    const body = { name: "สมชาย ใจดี", phone: "0812345678", email: "s@e.co", nationalId: "1101700230708", qty: 1, colors: ["ดำ"], purchase: "ผ่อน", konlaKanPlus: "ใช้", acceptTerms: true, acceptPdpa: true, idCard: "data:image/jpeg;base64,/9j/4AAQ", slip: "data:image/jpeg;base64,/9j/4AAQ", requestId: "abcd1234-ef" }
    const res = ctx.book_(body)
    expect(res.ok).toBe(true)
    const last = sheet.data[sheet.data.length - 1]
    expect(last[COLS.docNo - 1]).toBe(p + "0008")
    expect(last[COLS.code - 1]).toBe(res.bookingCode)
    expect(last[COLS.model - 1]).toBe("RZ5")
    expect(props.get("LAST_DOC_NO")).toBe(p + "0008")
  })
  test("setupDoc_ on a tab with only A..V does not throw", () => {
    const sheet = fakeSheet()
    sheet.maxCols = 22
    env(sheet, {})
    expect(() => g.setupDoc_(sheet)).not.toThrow()
    expect(sheet.inserted).toBe(1)
  })
  test("issueDocNumbers: mutes staff row before its token, leaves everything else alone, second run writes nothing", () => {
    const online = (o: object) => sheetRow({ bookedAt: "2026-12-10T10:00:00Z", status: ST.review, name: "ก", phone: "0812345678", email: "a@b.co", nationalId: "1101700230708", qty: 1, slipAt: "2026-12-10T10:00:00Z", ...o })
    const sheet = fakeSheet([
      online({ code: "RZ5-AAAAAA", requestId: "r1", token: "tok-1" }), // online, mail still due
      online({ name: "ช", email: "" }), // staff typed
      online({ code: "RZ5-CCCCCC", status: ST.cancelled, requestId: "r3", token: "tok-3" }) // cancelled
    ])
    const before = JSON.stringify(sheet.data)
    const { props } = env(sheet)
    ctx.issueDocNumbers()
    const d = sheet.data
    expect(d[1][COLS.docNo - 1]).toStartWith("PB-") // online row: number only
    expect(d[1][COLS.token - 1]).toBe("tok-1")
    expect(d[1][COLS.emailedAt - 1]).toBe("")
    expect(d[2][COLS.docNo - 1]).toStartWith("PB-") // staff row: number, token, no-mail mark
    expect(d[2][COLS.token - 1]).not.toBe("")
    expect(d[2][COLS.emailedAt - 1]).toBe("ไม่ส่ง")
    expect(d[3]).toEqual(JSON.parse(before)[3]) // cancelled row untouched
    expect(sheet.log.indexOf("mute Q3")).toBeGreaterThan(-1)
    expect(sheet.log.indexOf("mute Q3")).toBeLessThan(sheet.log.indexOf("flush"))
    expect(sheet.log.indexOf("flush")).toBeLessThan(sheet.log.indexOf("token write"))
    expect(props.get("LAST_DOC_NO")).toBe(String(d[2][COLS.docNo - 1]))
    const after = JSON.stringify(d)
    sheet.log.length = 0
    ctx.issueDocNumbers()
    expect(JSON.stringify(sheet.data)).toBe(after)
    expect(sheet.log.filter((l) => l.startsWith("mute") || l === "token write")).toEqual([])
  })
  test("setupDoc_ run twice inserts the columns once", () => {
    const sheet = fakeSheet()
    const { props } = env(sheet, {})
    g.setupDoc_(sheet)
    g.setupDoc_(sheet)
    expect(sheet.inserted).toBe(1)
    expect(sheet.data[0][COLS.docNo - 1]).toBe("เลขที่ใบจอง")
    expect(String(sheet.data[0][23])).toContain("HYPERLINK")
    expect(props.get("DOC_COLUMNS")).toBe("1")
  })
})

describe("print", () => {
  const online = (o: object = {}) => sheetRow({ bookedAt: "2026-12-10T10:00:00Z", code: "RZ5-ABC123", status: ST.review, name: "สมชาย", phone: "0812345678", email: "a@b.co", nationalId: "1101700230708", qty: 1, color: "ดำ", amount: 1000, slipAt: "2026-12-10T10:00:00Z", requestId: "req-1", token: "tok-1", docNo: "PB-6912-0001", ...o })
  test("printJob stores only tokens and returns the fragment link", () => {
    const { cache } = env(fakeSheet([online(), online({ code: "RZ5-ZZZ999", token: "tok-2", docNo: "PB-6912-0002" })]))
    const r = ctx.printJob({ by: "number", from: "PB-6912-0001", to: "PB-6912-0002" })
    expect(r).toMatchObject({ ok: true, count: 2 })
    const ticket = r.url.split("#j=")[1]
    expect(r.url).toBe("https://booking-pbike.c9n.co/print/#j=" + ticket)
    expect(JSON.parse(cache.get("print:" + ticket)!)).toEqual(["tok-1", "tok-2"])
  })
  test("printJob by all takes every printable row and skips cancelled ones", () => {
    const { cache } = env(fakeSheet([online({ docNo: "" }), online({ code: "RZ5-ZZZ999", token: "tok-2", status: ST.cancelled })]))
    const r = ctx.printJob({ by: "all" })
    expect(r).toMatchObject({ ok: true, count: 1, skipped: 1 })
    expect(JSON.parse(cache.get("print:" + r.url.split("#j=")[1])!)).toEqual(["tok-1"])
  })
  test("printJob reports a bad range as a failure", () => {
    env(fakeSheet([online()]))
    expect(ctx.printJob({ by: "number", from: "PB-6912-0009", to: "PB-6912-0001" })).toMatchObject({ ok: false })
  })
  test("print_: unknown ticket is expired", () => {
    env(fakeSheet([online()]))
    expect(g.print_({ ticket: "nope" })).toMatchObject({ ok: false, error: "expired" })
  })
  test("print_: rows come back without tokens, and a row cancelled since the job is dropped", () => {
    const sheet = fakeSheet([online(), online({ code: "RZ5-ZZZ999", token: "tok-2", docNo: "PB-6912-0002" })])
    env(sheet)
    const { url } = ctx.printJob({ by: "number", from: "PB-6912-0001", to: "PB-6912-0002" })
    const ticket = url.split("#j=")[1]
    sheet.data[2][COLS.status - 1] = ST.cancelled
    const out = g.print_({ ticket })
    expect(out.ok).toBe(true)
    expect(out.data.map((d: { docNo: string }) => d.docNo)).toEqual(["PB-6912-0001"])
    expect(JSON.stringify(out)).not.toContain("tok-")
  })
  test("doPost print never reaches book_", () => {
    env(fakeSheet([online()]))
    const out = JSON.parse(ctx.doPost({ postData: { contents: JSON.stringify({ action: "print", ticket: "nope" }) } }).getContent())
    expect(out.error).toBe("expired") // book_ would have said invalid-input
  })
  test("sidebar script parses", () => {
    const html: string = g.sidebarHtml_()
    const js = /<script>([\s\S]*)<\/script>/.exec(html)![1]
    expect(() => new Function(js)).not.toThrow()
  })
})
