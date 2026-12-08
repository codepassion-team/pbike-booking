import { expect, test } from "bun:test"
import { crc16, isValidNationalId, isValidThaiPhone, promptPayPayload } from "./booking"

test("crc16 check value", () => expect(crc16("123456789")).toBe("29B1"))

test("national id checksum", () => {
  expect(isValidNationalId("1101700230708")).toBe(true)
  expect(isValidNationalId("1-1017-00230-70-8")).toBe(true)
  expect(isValidNationalId("1101700230709")).toBe(false)
  expect(isValidNationalId("110170023070")).toBe(false)
})

test("phone", () => {
  expect(isValidThaiPhone("081-234 5678")).toBe(true)
  expect(isValidThaiPhone("81234567")).toBe(false)
})

test("promptpay payload: tax id, fixed amount", () => {
  const p = promptPayPayload("0105556123456", 3000)
  expect(p.startsWith("000201010212")).toBe(true)
  expect(p).toContain("29370016A00000067701011102130105556123456")
  expect(p).toContain("54073000.00")
  expect(p.slice(-4)).toBe(crc16(p.slice(0, -4)))
})

test("promptpay payload: mobile becomes 0066…", () => {
  expect(promptPayPayload("081-234-5678", 1000)).toContain("01130066812345678")
})
