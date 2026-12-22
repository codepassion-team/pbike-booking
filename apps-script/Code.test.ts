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
const COLS = { bookedAt: 1, code: 2, status: 3, name: 4, phone: 5, email: 6, nationalId: 7, qty: 8, color: 9, purchase: 10, plus: 11, amount: 12, slipAt: 14, emailedAt: 17, requestId: 18, token: 19, model: 22, docNo: 23, price: 25, subsidy: 26, extra: 27, gift: 28 }
const WIDTH = 28
const sheetRow = (o: Record<string, unknown>) => {
  const r: unknown[] = Array(WIDTH).fill("")
  for (const [k, v] of Object.entries(o)) r[COLS[k as keyof typeof COLS] - 1] = v
  return r
}
function fakeSheet(rows: unknown[][] = [], bare = false) {
  const data: unknown[][] = bare ? rows : [Array(WIDTH).fill(""), ...rows]
  if (!bare) data[0][21] = "รุ่น"
  const cell = (r: number, c: number) => data[r - 1]?.[c - 1] ?? ""
  const sheet = {
    data,
    inserted: 0,
    insertedAt: [] as number[][],
    reads: 0,
    writes: [] as number[][],
    maxCols: bare ? 26 : WIDTH,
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
    getDataRange: () => ({ getValues: () => data.map((r) => [...r]) }),
    setFrozenRows: () => {},
    insertColumnsAfter: (col: number, n: number) => (sheet.inserted++, sheet.insertedAt.push([col, n]), (sheet.maxCols += n)),
    getRange(r: number, c: number, nr = 1, nc = 1) {
      if (c > sheet.maxCols) throw new Error("column out of range")
      if (r > sheet.maxRows) throw new Error("row out of range")
      sheet.reads++
      const range = {
        getValues: () => Array.from({ length: nr }, (_, i) => Array.from({ length: nc }, (_, j) => cell(r + i, c + j))),
        getValue: () => cell(r, c),
        setValues(v: unknown[][]) {
          if (c === COLS.token) sheet.log.push("token write")
          sheet.writes.push([r, c, v[0]?.length ?? 0])
          v.forEach((row, i) =>
            row.forEach((x, j) => {
              while (data.length < r + i) data.push(bare ? [] : Array(WIDTH).fill(""))
              data[r + i - 1][c + j - 1] = x
            })
          )
          return range
        },
        setValue: (v: unknown) => range.setValues([[v]]),
        setFontWeight: () => range,
        setDataValidation: () => range,
        setFormula: (f: string) => range.setValues([[f]])
      }
      return range
    }
  }
  return sheet
}
type Sheet = ReturnType<typeof fakeSheet>
const folder = { getFoldersByName: () => ({ hasNext: () => true, next: () => folder }), createFile: () => ({ getUrl: () => "https://drive/x" }) }
const validation: unknown = new Proxy({}, { get: (_, k) => (k === "build" ? () => ({}) : () => validation) })
// tabs: the other tabs of the spreadsheet; an Error value makes reading that tab throw.
function env(sheet: Sheet, initial: Record<string, string> = { CATALOGUE: "1" }, tabs: Record<string, Sheet | Error> = {}) {
  const props = new Map(Object.entries(initial))
  const cache = new Map<string, string>()
  const reads: string[] = []
  let locked = false
  Object.assign(ctx, {
    SpreadsheetApp: {
      getActiveSpreadsheet: () => ({
        getSheetByName: (name: string) => {
          if (name === "Bookings") {
            if (locked) throw new Error("getSheet_ while holding the lock")
            return sheet
          }
          reads.push(name)
          const t = tabs[name]
          if (t instanceof Error) throw t
          return t ?? null
        },
        insertSheet: (name: string, at: number) => {
          sheet.log.push(`insert ${name} at ${at}`)
          return (tabs[name] = fakeSheet([], true))
        },
        getNumSheets: () => 1 + Object.keys(tabs).length
      }),
      newDataValidation: () => validation,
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
  return { props, cache, tabs: tabs as Record<string, Sheet>, reads }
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
  test("colour is checked per model by pickModel_, not here", () => expect(g.validateBooking_(valid({ colors: ["ชมพู"] })).ok).toBe(true))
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
    ["colour too long", { colors: ["x".repeat(41)] }],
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

// ---------- model catalogue ----------

const CAT_H = ["ยี่ห้อ", "รุ่น", "สี", "ราคาปกติ", "เงินอุดหนุน", "ส่วนลดเพิ่ม", "ของแถม", "ลิงก์แคตตาล็อก", "เปิด/ปิดขาย"]
//                brand   model  colours price subsidy extra gift link status
const cat = (...rows: unknown[][]) => ctx.parseCatalogue_([CAT_H, ...rows])
const catTab = (...rows: unknown[][]) => fakeSheet([CAT_H, ...rows], true)
const RZ5ROW = ["DECO", "RZ5", "ขาว, เทา, ดำ", 63900, 17000, "", "", "", "เปิด"]
const AJROW = ["AJ EV", "BEATS", "", 59990, 17000, 5000, "หมวก", "https://example.com/beats", "เปิด"]
const HANNAH = ["DECO", "Hannah", "แดง\nฟ้า", "", "", "", "", "", "เปิด"]

describe("money_", () => {
  const table: [unknown, number | null][] = [
    [63900, 63900],
    ["63,900", 63900],
    ["63,900 บาท", 63900],
    [" 63900 ", 63900],
    ["-17,000", 17000],
    [-17000, 17000],
    ["1,234.50", 1234.5],
    ["", null],
    ["abc", null],
    ["12abc", null],
    [NaN, null],
    [null, null],
    [new Date(), null]
  ]
  for (const [input, out] of table) test(String(input), () => expect(ctx.money_(input)).toBe(out))
})

describe("priceOf_", () => {
  test("blank deduction is 0", () => expect(ctx.priceOf_(63900, 17000, "")).toEqual({ price: 63900, subsidy: 17000, extra: 0 }))
  test("no price, garbage price, garbage deduction, net <= 0 give no price", () => {
    for (const a of [["", 1, 1], ["abc", 0, 0], [0, 0, 0], [100, "x", ""], [100, "", "x"], [100, 60, 40], [100, 200, ""]]) expect(ctx.priceOf_(...a)).toBe(null)
  })
})

describe("parseCatalogue_", () => {
  test("reads models by header name, even when staff moved a column", () => {
    const moved = ctx.parseCatalogue_([["หมายเหตุ", ...CAT_H], ["x", ...RZ5ROW]])
    expect(moved.models[0]).toMatchObject({ id: "RZ5", brand: "DECO", model: "RZ5", price: 63900, subsidy: 17000, extra: 0, open: true })
  })
  test("a missing header makes the whole catalogue unavailable", () => {
    expect(ctx.parseCatalogue_([CAT_H.slice(1), RZ5ROW.slice(1)])).toBe(null)
    expect(ctx.parseCatalogue_([])).toBe(null)
  })
  test("DECO RZ5 has the id RZ5 and the colours split on comma and newline", () => {
    const m = cat(RZ5ROW, HANNAH).models
    expect(m[0].colors).toEqual(["ขาว", "เทา", "ดำ"])
    expect(m[1]).toMatchObject({ id: "DECO Hannah", colors: ["แดง", "ฟ้า"] })
    expect(m[1].price).toBeUndefined()
  })
  test("the brand is not doubled when the model starts with it, rows without brand or model are skipped", () => {
    const m = cat(["DECO", "DECO Luciano", "", "", "", "", "", "", ""], ["", "Orphan"], ["Yadea", ""]).models
    expect(m.map((x: { id: string }) => x.id)).toEqual(["DECO Luciano"])
  })
  test("closed = starts with ปิด, blank is open", () => {
    const m = cat([...HANNAH.slice(0, 8), "ปิดขาย"], ["EM", "Arena", "", "", "", "", "", "", ""]).models
    expect(m.map((x: { open: boolean }) => x.open)).toEqual([false, true])
  })
  test("duplicate names: an open row wins", () => {
    const m = cat([...HANNAH.slice(0, 8), "ปิด"], HANNAH, [...HANNAH.slice(0, 8), "ปิด"]).models
    expect(m).toHaveLength(1)
    expect(m[0].open).toBe(true)
  })
  test("invalid price leaves the price fields out", () => {
    expect(cat(["DECO", "Bello", "", "abc", 1, 1, "", "", ""]).models[0]).not.toHaveProperty("price")
    expect(cat(["DECO", "Bello", "", 100, 60, 40, "", "", ""]).models[0]).not.toHaveProperty("price")
  })
  test("a model id over 60 chars is never offered, colours over 40 are dropped (the server would refuse them after payment)", () => {
    const m = cat(["DECO", "x".repeat(57), "", "", "", "", "", "", ""], ["DECO", "ok", "แดง, " + "ก".repeat(41), "", "", "", "", "", ""]).models
    expect(m.map((x: { id: string }) => x.id)).toEqual(["DECO ok"])
    expect(m[0].colors).toEqual(["แดง"])
  })
  test("brand EM does not swallow the model EMOTO X", () => expect(cat(["EM", "EMOTO X", "", "", "", "", "", "", ""]).models[0].id).toBe("EM EMOTO X"))
  test("link: https only", () => {
    const link = (l: string) => cat(["DECO", "Bello", "", "", "", "", "", l, ""]).models[0].link
    expect(link("https://example.com/a?b=1")).toBe("https://example.com/a?b=1")
    for (const bad of ["javascript:alert(1)", "http://example.com", "https://a.com/x\"onclick=1", "https://a.com/'x", "https://a.com/<x>", "https://a.com/ x", "https://a.com/" + "x".repeat(2000)]) expect(link(bad)).toBe("")
  })
  test("brands are listed, and brandOf_ takes the longest brand that prefixes the model", () => {
    const c = cat(RZ5ROW, AJROW, ["AJ", "X", "", "", "", "", "", "", ""])
    expect(ctx.brandOf_(c, "AJ EV BEATS")).toBe("AJ EV")
    expect(ctx.brandOf_(c, "RZ5")).toBe("DECO")
    expect(ctx.brandOf_(c, "aj ev old model")).toBe("AJ EV")
    expect(ctx.brandOf_(c, "Hannah")).toBe("")
    expect(ctx.brandOf_(null, "DECO Hannah")).toBe("")
  })
})

describe("pickModel_", () => {
  const input = (model: string, colors: string[], plus = "ใช้") => ({ model, colors, konlaKanPlus: plus })
  const c = () => cat(RZ5ROW, AJROW, HANNAH, ["Yadea", "GT80", "", "", "", "", "", "", "ปิด"], ["EM", "Arena", "", 100, 60, 40, "", "", ""])
  test("a closed model is refused, matched by id or label", () => {
    const r = ctx.pickModel_(c(), input("yadea gt80", ["ขาว"]))
    expect(r).toMatchObject({ ok: false, error: "model-closed" })
    expect(r.message).toContain("063-832-3868")
  })
  test("RZ5: id or label, canonical id stored", () => {
    expect(ctx.pickModel_(c(), input("DECO RZ5", ["ดำ"]))).toMatchObject({ ok: true, model: "RZ5" })
    expect(ctx.pickModel_(null, input("deco rz5", ["ดำ"]))).toMatchObject({ ok: true, model: "RZ5" })
  })
  test("RZ5 never refuses a colour: the buyer has paid and /pay/ has no colour control (typed, unlisted, renamed, blank list, no tab)", () => {
    const blank = cat(["DECO", "RZ5", "", 63900, 17000, "", "", "", "เปิด"])
    const c2 = cat(["DECO", "RZ5", "ส้ม", 63900, 17000, "", "", "", ""])
    for (const cc of [blank, c2, cat(HANNAH), null]) for (const col of ["ขาว", "สีขาว", "ชมพู"]) expect(ctx.pickModel_(cc, input("RZ5", [col])).ok).toBe(true)
  })
  test("another listed model accepts any colour as typed, and stores the canonical id", () => {
    expect(ctx.pickModel_(c(), input(" deco  hannah ", ["ม่วง"]))).toMatchObject({ ok: true, model: "DECO Hannah" })
    expect(ctx.pickModel_(c(), input("DECO Hannah", ["แดง"])).ok).toBe(true)
  })
  test("unlisted model, or no catalogue: accepted as typed, blank snapshot", () => {
    for (const cc of [c(), null]) {
      const r = ctx.pickModel_(cc, input("Honda Cub", ["แดง"]))
      expect(r).toMatchObject({ ok: true, model: "Honda Cub", snap: { price: "", subsidy: "", extra: "", gift: "" } })
    }
  })
  test("snapshot: ใช้ keeps the deductions, ไม่ใช้ zeroes them, blank price = none, gift is frozen", () => {
    expect(ctx.pickModel_(c(), input("AJ EV BEATS", ["แดง"])).snap).toEqual({ price: 59990, subsidy: 17000, extra: 5000, gift: "หมวก" })
    expect(ctx.pickModel_(c(), input("AJ EV BEATS", ["แดง"], "ไม่ใช้")).snap).toEqual({ price: 59990, subsidy: 0, extra: 0, gift: "หมวก" })
    expect(ctx.pickModel_(c(), input("DECO Hannah", ["แดง"])).snap).toEqual({ price: "", subsidy: "", extra: "", gift: "" })
  })
})

describe("catalogue setup", () => {
  const run = (sheet: Sheet, tabs: Record<string, Sheet | Error> = {}, props: Record<string, string> = {}) => {
    const e = env(sheet, props, tabs)
    ctx.setupCatalogue_(sheet)
    return e
  }
  test("inserts Y..AB after X, creates both tabs at the end, seeds them, sets CATALOGUE last", () => {
    const sheet = fakeSheet()
    sheet.maxCols = 24
    const { props, tabs } = run(sheet)
    expect(sheet.insertedAt).toEqual([[24, 4]])
    expect(sheet.data[0].slice(24, 28)).toEqual(["ราคาปกติ", "เงินอุดหนุน", "ส่วนลดเพิ่ม", "ของแถม"])
    expect(sheet.log.filter((l) => l.startsWith("insert"))).toEqual(["insert รุ่นรถ at 1", "insert ข้อความ at 2"])
    expect(tabs["ข้อความ"].data).toEqual([["หัวข้อ", "ข้อความ"], ["เอกสารที่ต้องเตรียม", ""], ["ขั้นตอนการใช้สิทธิ์", ""]])
    expect(tabs["รุ่นรถ"].data[0]).toEqual(CAT_H)
    expect(sheet.log.lastIndexOf("flush")).toBeGreaterThan(-1)
    expect(props.get("CATALOGUE")).toBe("1")
  })
  test("seed: models from the old list, RZ5 with its colours, AJ EV nets, no invented colours or gifts", () => {
    const { tabs } = run(fakeSheet())
    const c = ctx.parseCatalogue_(tabs["รุ่นรถ"].data)
    const net = (id: string) => {
      const m = c.models.find((x: { id: string }) => x.id === id)
      return m.price - m.subsidy - m.extra
    }
    expect(c.models.find((m: { id: string }) => m.id === "RZ5").colors).toEqual([...COLORS])
    expect(["RZ5", "AJ EV NCV", "AJ EV GODDESS", "AJ EV BEATS", "AJ EV TAURUS"].map(net)).toEqual([46900, 112990, 42990, 37990, 27990])
    expect(c.models.filter((m: { brand: string }) => m.brand === "AJ EV").map((m: { colors: string[] }) => m.colors)).toEqual([
      ["เทา", "ขาว"],
      ["ขาว", "เทา", "ดำ", "น้ำเงิน"],
      ["ขาวมุก", "แดง", "น้ำเงิน", "เงิน", "ดำ", "ฟ้า"],
      ["เขียว", "แดง", "ขาว", "เทา"]
    ])
    const colours = (id: string) => c.models.find((m: { id: string }) => m.id === id).colors
    expect(colours("DECO Purra Plus")).toEqual(["เขียว", "ขาว", "เทา", "น้ำตาลอ่อน", "ม่วง"])
    expect(colours("EM Legend Vintage")).toEqual(["ครีม", "แดง", "ดำ"])
    expect(c.models.filter((m: { colors: string[] }) => !m.colors.length).map((m: { id: string }) => m.id)).toEqual(["Sagasonic Queen"])
    expect(c.models.filter((m: { brand: string }) => m.brand === "AJ EV").map((m: { link: string }) => m.link)).toEqual(["ncv", "goddess", "beats", "taurus"].map((m) => `https://www.aj-ev.com/${m}.php`))
    expect(c.models.find((m: { id: string }) => m.id === "DECO Hannah").colors).toEqual(["แดง", "ฟ้า", "ขาว", "ดำ", "เทา"])
    expect(c.models.find((m: { id: string }) => m.id === "Yadea GT80-P")).toMatchObject({ brand: "Yadea", model: "GT80-P", open: true })
    expect(c.models.length).toBe(1 + 10 + 6 + 5 + 5 + 5 + 4)
    expect(c.models.every((m: { gift: string; open: boolean }) => m.gift === "" && m.open)).toBe(true)
  })
  test("twice inserts and seeds once", () => {
    const sheet = fakeSheet()
    const { tabs, props } = run(sheet)
    props.delete("CATALOGUE")
    const seeded = JSON.stringify(tabs["รุ่นรถ"].data)
    ctx.setupCatalogue_(sheet)
    expect(sheet.inserted).toBe(1)
    expect(JSON.stringify(tabs["รุ่นรถ"].data)).toBe(seeded)
    expect(sheet.log.filter((l) => l.startsWith("insert"))).toHaveLength(2)
  })
  test("an existing edited tab is left alone, an empty one is seeded", () => {
    const edited = catTab(["DECO", "Mine", "", "", "", "", "", "", ""])
    const empty = fakeSheet([], true)
    const { tabs } = run(fakeSheet(), { รุ่นรถ: edited, ข้อความ: empty })
    expect(tabs["รุ่นรถ"].data).toHaveLength(2)
    expect(tabs["รุ่นรถ"].data[1][1]).toBe("Mine")
    expect(empty.data).toHaveLength(3)
    expect(tabs["ข้อความ"].log).toEqual([])
  })
  test("staff notes in Y/Z are pushed right, not overwritten", () => {
    const sheet = fakeSheet()
    sheet.data[0][24] = "my note" // old Y
    run(sheet)
    expect(sheet.insertedAt).toEqual([[24, 4]])
  })
  test("a sheet that already has the columns is not touched", () => {
    const sheet = fakeSheet()
    sheet.data[0].splice(24, 4, "ราคาปกติ", "เงินอุดหนุน", "ส่วนลดเพิ่ม", "ของแถม")
    run(sheet)
    expect(sheet.inserted).toBe(0)
  })
  test("with CATALOGUE set, getSheet_ reads no range", () => {
    const sheet = fakeSheet()
    env(sheet)
    expect(ctx.getSheet_()).toBe(sheet)
    expect(sheet.reads).toBe(0)
  })
  test("opening the print panel sets the catalogue up, so the owner sees it before go-live", () => {
    const sheet = fakeSheet()
    const { props } = env(sheet, { DOC_COLUMNS: "1" })
    ctx.HtmlService = { createHtmlOutput: () => ({ setTitle: () => ({}) }) }
    ctx.SpreadsheetApp.getUi = () => ({ showSidebar: () => {} })
    ctx.showPrintPanel()
    expect(props.get("CATALOGUE")).toBe("1")
    expect(sheet.data[0].slice(24, 28)).toEqual(["ราคาปกติ", "เงินอุดหนุน", "ส่วนลดเพิ่ม", "ของแถม"])
  })
  test("without it, getSheet_ sets the catalogue up", () => {
    const sheet = fakeSheet()
    const { props } = env(sheet, { DOC_COLUMNS: "1" })
    ctx.getSheet_()
    expect(props.get("CATALOGUE")).toBe("1")
  })
})

describe("catalogue in requests", () => {
  const online = (o: object = {}) => sheetRow({ bookedAt: "2026-12-10T10:00:00Z", code: "RZ5-ABC123", status: ST.review, name: "สมชาย", phone: "0812345678", email: "a@b.co", nationalId: "1101700230708", qty: 1, color: "ดำ", amount: 1000, slipAt: "2026-12-10T10:00:00Z", requestId: "req-1", token: "tok-1", model: "RZ5", docNo: "PB-6912-0001", ...o })
  const get = (p: object) => JSON.parse(ctx.doGet({ parameter: p }).getContent())
  const texts = () => fakeSheet([["หัวข้อ", "ข้อความ"], ["เอกสารที่ต้องเตรียม", " บัตร\nสลิป "], ["ขั้นตอนการใช้สิทธิ์", ""]], true)

  test("status carries the models and the texts", () => {
    env(fakeSheet([online()]), undefined, { รุ่นรถ: catTab(RZ5ROW, AJROW, [...HANNAH.slice(0, 8), "ปิด"]), ข้อความ: texts() })
    const out = get({})
    expect(out.models.map((m: { id: string; open: boolean }) => [m.id, m.open])).toEqual([["RZ5", true], ["AJ EV BEATS", true], ["DECO Hannah", false]])
    expect(out.models[1]).toMatchObject({ brand: "AJ EV", model: "BEATS", price: 59990, subsidy: 17000, extra: 5000, gift: "หมวก", link: "https://example.com/beats", colors: [] })
    expect(out.texts).toEqual({ docs: "บัตร\nสลิป", steps: "" })
    expect(out).toMatchObject({ ok: true, open: true })
  })
  test("a broken or missing tab gives models null and blank texts, never an error", () => {
    env(fakeSheet([online()]), undefined, { รุ่นรถ: new Error("boom") })
    expect(get({})).toMatchObject({ ok: true, models: null, texts: { docs: "", steps: "" } })
    env(fakeSheet([online()]), undefined, { รุ่นรถ: fakeSheet([["x"]], true), ข้อความ: new Error("boom") })
    expect(get({})).toMatchObject({ ok: true, models: null, texts: { docs: "", steps: "" } })
    env(fakeSheet([online()]))
    expect(get({}).models).toBe(null)
  })
  test("?t, ?code and mail do not read the tabs", () => {
    const { reads } = env(fakeSheet([online({ gift: "หมวก", price: 59990, subsidy: 17000, extra: 5000 })]), undefined, { รุ่นรถ: catTab(RZ5ROW) })
    ctx.PropertiesService.getScriptProperties().setProperty("N8N_KEY", "k")
    get({ t: "tok-1" })
    get({ code: "RZ5-ABC123", phone: "0812345678" })
    const mail = get({ mail: "pending", key: "k" })
    expect(reads).toEqual([])
    expect(mail.data[0]).toMatchObject({ gift: "หมวก", price: 59990 })
  })
  test("document GET: brand, frozen snapshot, texts", () => {
    env(fakeSheet([online({ model: "AJ EV BEATS", price: "59,990", subsidy: 17000, extra: 5000, gift: "หมวก" })]), undefined, { รุ่นรถ: catTab(AJROW), ข้อความ: texts() })
    const out = get({ t: "tok-1", doc: "1" })
    expect(out).toMatchObject({ brand: "AJ EV", price: 59990, subsidy: 17000, extra: 5000, gift: "หมวก", texts: { docs: "บัตร\nสลิป" } })
  })
  test("an old row has no price keys, and a tab price changed later does not change a booked document", () => {
    const sheet = fakeSheet([online({ model: "AJ EV BEATS", price: 59990, subsidy: 0, extra: 0 }), online({ token: "tok-2", requestId: "r2", model: "DECO Hannah" })])
    env(sheet, undefined, { รุ่นรถ: catTab(["AJ EV", "BEATS", "", 99999, 1, 1, "", "", ""]) })
    const fresh = get({ t: "tok-1", doc: "1" })
    expect([fresh.price, fresh.subsidy, fresh.extra]).toEqual([59990, 0, 0])
    const old = get({ t: "tok-2", doc: "1" })
    expect(old).not.toHaveProperty("price")
    expect(old).not.toHaveProperty("subsidy")
    expect(old).not.toHaveProperty("extra")
    expect(old.brand).toBe("")
  })
  test("garbage snapshot cells give no price rather than a wrong net", () => {
    env(fakeSheet([online({ price: "abc", subsidy: 1 }), online({ token: "tok-2", requestId: "r2", price: 100, subsidy: 200 })]), undefined, { รุ่นรถ: catTab(RZ5ROW) })
    for (const t of ["tok-1", "tok-2"]) expect(get({ t, doc: "1" })).not.toHaveProperty("price")
  })
  test("print: brand and snapshot per document, one top-level texts, one tab read each", () => {
    const { reads } = env(fakeSheet([online({ model: "AJ EV BEATS", price: 59990, subsidy: 17000, extra: 5000 }), online({ token: "tok-2", requestId: "r2", docNo: "PB-6912-0002" })]), undefined, { รุ่นรถ: catTab(AJROW, RZ5ROW), ข้อความ: texts() })
    const { url } = ctx.printJob({ by: "number", from: "PB-6912-0001", to: "PB-6912-0002" })
    reads.length = 0
    const out = g.print_({ ticket: url.split("#j=")[1] })
    expect(out.texts.docs).toBe("บัตร\nสลิป")
    expect(out.data.map((d: { brand: string }) => d.brand)).toEqual(["AJ EV", "DECO"])
    expect(out.data[0]).toMatchObject({ price: 59990, extra: 5000 })
    expect(out.data[0]).not.toHaveProperty("texts")
    expect(reads).toEqual(["รุ่นรถ", "ข้อความ"])
  })
})

describe("book_ with the catalogue", () => {
  const body = (o: object = {}) => ({ ...valid(), requestId: "cat-req-001", website: "", ...o })
  const last = (sheet: Sheet) => sheet.data[sheet.data.length - 1]
  const snap = (sheet: Sheet) => last(sheet).slice(24, 28)
  const mk = (cats: Sheet | Error | undefined = catTab(RZ5ROW, AJROW, HANNAH, ["Yadea", "GT80", "", "", "", "", "", "", "ปิด"])) => {
    const sheet = fakeSheet()
    env(sheet, undefined, cats ? { รุ่นรถ: cats } : {})
    return sheet
  }
  test("prices in the body are ignored: the tab decides", () => {
    const sheet = mk()
    const r = ctx.book_(body({ model: "AJ EV BEATS", colors: ["แดง"], price: 1, subsidy: 99999, extra: 99999, gift: "ทอง" }))
    expect(r.ok).toBe(true)
    expect(snap(sheet)).toEqual([59990, 17000, 5000, "หมวก"])
    expect(last(sheet)[COLS.model - 1]).toBe("AJ EV BEATS")
  })
  test("ไม่ใช้ freezes zero deductions", () => {
    const sheet = mk()
    ctx.book_(body({ model: "ajev beats", colors: ["แดง"], konlaKanPlus: "ไม่ใช้" }))
    expect(snap(sheet)).toEqual([59990, 0, 0, "หมวก"])
  })
  test("RZ5 snapshot", () => {
    const sheet = mk()
    ctx.book_(body({ model: "RZ5", colors: ["ดำ"] }))
    expect(snap(sheet)).toEqual([63900, 17000, 0, ""])
  })
  test("typed 'DECO RZ5' with a colour of the buyer's own words books as RZ5", () => {
    const sheet = mk()
    expect(ctx.book_(body({ model: "DECO RZ5", colors: ["สีขาว"] })).ok).toBe(true)
    expect(last(sheet)[COLS.model - 1]).toBe("RZ5")
    expect(last(sheet)[COLS.color - 1]).toBe("สีขาว")
  })
  test("a model without a price, an unlisted model: blank snapshot, saved", () => {
    const sheet = mk()
    ctx.book_(body({ model: "DECO Hannah", colors: ["ม่วง"] }))
    expect(snap(sheet)).toEqual(["", "", "", ""])
    ctx.book_(body({ model: "Honda Cub", colors: ["ม่วง"], requestId: "cat-req-002" }))
    expect(last(sheet)[COLS.model - 1]).toBe("Honda Cub")
  })
  test("a closed model is refused before any file is saved", () => {
    const sheet = mk()
    let saved = false
    ctx.DriveApp = { getFolderById: () => ({ ...folder, getFoldersByName: () => ((saved = true), folder.getFoldersByName()) }) }
    expect(ctx.book_(body({ model: "Yadea GT80", colors: ["ขาว"] }))).toMatchObject({ ok: false, error: "model-closed" })
    expect(sheet.data).toHaveLength(1)
    expect(saved).toBe(false)
    ctx.DriveApp = { getFolderById: () => folder }
  })
  test("a retry of a saved booking succeeds even after its model closed", () => {
    const tab = catTab(RZ5ROW, HANNAH)
    const sheet = fakeSheet()
    env(sheet, undefined, { รุ่นรถ: tab })
    const first = ctx.book_(body({ model: "DECO Hannah", colors: ["แดง"] }))
    tab.data[2][8] = "ปิด"
    expect(ctx.book_(body({ model: "DECO Hannah", colors: ["แดง"] }))).toEqual({ ok: true, bookingCode: first.bookingCode, token: first.token })
    expect(sheet.data).toHaveLength(2)
  })
  test("a broken tab still saves the booking, with no snapshot", () => {
    const sheet = mk(new Error("boom"))
    expect(ctx.book_(body({ model: "RZ5", colors: ["ดำ"] })).ok).toBe(true)
    expect(snap(sheet)).toEqual(["", "", "", ""])
  })
  test("a gift starting with = is defused", () => {
    const sheet = mk(catTab(["DECO", "RZ5", "", 63900, 17000, "", "=1+1", "", ""]))
    ctx.book_(body({ model: "RZ5", colors: ["ดำ"] }))
    expect(snap(sheet)[3]).toBe("'=1+1")
  })
  test("column X is never written", () => {
    const sheet = mk()
    ctx.book_(body({ model: "RZ5", colors: ["ดำ"] }))
    expect(sheet.writes.every(([, c, n]) => c > 24 || c + n - 1 < 24)).toBe(true)
  })
})

describe("issuePlan_ snapshots (staff-typed rows)", () => {
  const now = new Date("2026-12-22T03:00:00Z")
  const base = { status: ST.review, name: "ก", slipAt: "2026-12-08T10:00:00Z", email: "a@b.co", docNo: "", token: "", requestId: "", emailedAt: "", model: "RZ5", plus: "ใช้", price: "", subsidy: "", extra: "", gift: "" }
  let c: unknown
  beforeAll(() => void (c = cat(RZ5ROW, AJROW, [...HANNAH.slice(0, 8), "ปิด"])))
  const plan = (rows: object[], cc: unknown = c) => g.issuePlan_(rows.map((r, i) => ({ row: i + 2, ...base, ...r })), "", now, () => "tok", cc)
  const snapOf = (r: object, cc: unknown = c) => plan([r], cc).changes[0].snap
  test("a typed row gets the tab price for its plan", () => {
    expect(snapOf({})).toEqual({ price: 63900, subsidy: 17000, extra: 0, gift: "" })
    expect(snapOf({ model: "AJ EV BEATS", plus: "ไม่ใช้" })).toEqual({ price: 59990, subsidy: 0, extra: 0, gift: "หมวก" })
  })
  test("a closed model still gets one", () => expect(snapOf({ model: "DECO Hannah" })).toBeDefined())
  test("no snapshot: online row, hand-typed Y..AB, plus blank, unknown model, no catalogue, nothing to freeze", () => {
    for (const r of [{ requestId: "r1", token: "t" }, { price: 50000 }, { gift: "x" }, { subsidy: 0 }, { plus: "" }, { plus: "อื่น" }, { model: "Honda" }]) expect(snapOf(r)).toBeUndefined()
    expect(snapOf({}, null)).toBeUndefined()
    expect(snapOf({ model: "DECO Hannah" })).toEqual({ price: "", subsidy: "", extra: "", gift: "" }) // listed, so frozen blank
  })
  test("an old online row's output is unchanged", () => {
    expect(plan([{ requestId: "r1", token: "t1", emailedAt: "2026-12-09" }]).changes).toEqual([{ row: 2, docNo: "PB-6912-0001", token: "", mute: false }])
  })
  test("issueDocNumbers writes the snapshot of that row only, never a column block", () => {
    const row = (o: object) => sheetRow({ bookedAt: "2026-12-10T10:00:00Z", status: ST.review, name: "ก", phone: "0812345678", email: "", nationalId: "1101700230708", qty: 1, slipAt: "2026-12-10T10:00:00Z", plus: "ใช้", model: "RZ5", ...o })
    const sheet = fakeSheet([row({}), row({ price: 1, requestId: "r1", token: "t" }), row({ price: 55555 })])
    env(sheet, undefined, { รุ่นรถ: catTab(RZ5ROW) })
    ctx.issueDocNumbers()
    expect(sheet.data[1].slice(24, 28)).toEqual([63900, 17000, 0, ""])
    expect(sheet.data[2][24]).toBe(1) // online row untouched
    expect(sheet.data[3][24]).toBe(55555) // hand-typed wins
    expect(sheet.writes.filter(([, c, n]) => c === 25 && n === 4)).toHaveLength(1)
  })
})
