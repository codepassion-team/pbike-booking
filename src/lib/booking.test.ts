import { expect, test } from "bun:test"
import { isValidNationalId, isValidThaiPhone } from "./booking"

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
