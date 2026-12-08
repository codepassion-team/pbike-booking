// DECO RZ5 online booking backend: Google Apps Script Web App bound to the bookings sheet.
// Setup: apps-script/README.md. Keep COLORS / MAX_UNITS / DEPOSIT / GIFT_LIMIT in sync with src/lib/booking.ts.

var SHEET_NAME = "Bookings";
var COLORS = ["ขาว", "เทา", "ดำ"];
var MAX_UNITS = 3;
var DEPOSIT = 1000;
var GIFT_LIMIT = 300;
var STATUSES = ["รอตรวจสลิป", "ยืนยันแล้ว", "สลิปไม่ผ่าน", "ยกเลิก"];
var CANCELLED = "ยกเลิก";
var ALLOWED_HOSTS = ["localhost"]; // plus *.workers.dev; add the production domain here
var MAX_FILE_BYTES = 5 * 1024 * 1024;

// Column order is the contract with the sheet. P and Q are formulas set by setup_().
var HEADERS = [
  "เวลา", "รหัสจอง", "สถานะ", "ชื่อ-นามสกุล", "เบอร์", "เลขบัตรประชาชน", "จำนวนคัน", "สี",
  "ซื้อสด/ผ่อน", "คนละคัน Plus", "ยอดโอน", "สลิป", "บัตรประชาชน", "หมายเหตุ", "requestId"
];
var COL = { time: 1, code: 2, status: 3, qty: 7, requestId: 15 };

// ---------- pure logic (unit-tested in Code.test.ts) ----------

function fail_(error, message) {
  return { ok: false, error: error, message: message };
}

function str_(v) {
  return String(v == null ? "" : v).trim();
}

function nationalIdOk_(d) {
  if (!/^\d{13}$/.test(d)) return false;
  var sum = 0;
  for (var i = 0; i < 12; i++) sum += Number(d.charAt(i)) * (13 - i);
  return (11 - (sum % 11)) % 10 === Number(d.charAt(12));
}

function validateInput_(b) {
  b = b || {};
  var name = str_(b.name);
  var phone = str_(b.phone).replace(/[\s-]/g, "");
  var nationalId = str_(b.nationalId).replace(/\D/g, "");
  var qty = Number(b.qty);
  var colors = Array.isArray(b.colors) ? b.colors.map(str_) : [];
  var purchase = str_(b.purchase);
  var plus = str_(b.konlaKanPlus);
  if (name.length < 2 || name.length > 100) return fail_("invalid-input", "กรุณากรอกชื่อ-นามสกุล");
  if (!/^0\d{9}$/.test(phone)) return fail_("invalid-input", "เบอร์โทรศัพท์ต้องเป็นตัวเลข 10 หลัก ขึ้นต้นด้วย 0");
  if (!nationalIdOk_(nationalId)) return fail_("invalid-input", "เลขบัตรประชาชนไม่ถูกต้อง");
  if (!(qty >= 1 && qty <= MAX_UNITS && Math.floor(qty) === qty)) return fail_("invalid-input", "จำนวนคันไม่ถูกต้อง");
  if (colors.length !== qty || colors.some(function (c) { return COLORS.indexOf(c) === -1; })) return fail_("invalid-input", "กรุณาเลือกสีให้ครบทุกคัน");
  if (["ซื้อสด", "ผ่อน"].indexOf(purchase) === -1) return fail_("invalid-input", "กรุณาเลือกซื้อสดหรือผ่อน");
  if (["ใช้", "ไม่ใช้"].indexOf(plus) === -1) return fail_("invalid-input", "กรุณาเลือกว่าจะใช้สิทธิ์คนละคัน Plus หรือไม่");
  if (b.acceptTerms !== true || b.acceptPdpa !== true) return fail_("invalid-input", "กรุณายอมรับเงื่อนไขและการเก็บข้อมูล");
  var slip = parseImage_(b.slip);
  var idCard = parseImage_(b.idCard);
  if (!slip) return fail_("invalid-input", "กรุณาแนบสลิปการโอน (ไฟล์รูป ไม่เกิน 5MB)");
  if (!idCard) return fail_("invalid-input", "กรุณาแนบรูปบัตรประชาชน (ไฟล์รูป ไม่เกิน 5MB)");
  var requestId = str_(b.requestId);
  if (!/^[\w-]{8,64}$/.test(requestId)) return fail_("invalid-input", "คำขอไม่ถูกต้อง กรุณาโหลดหน้าใหม่");
  return {
    ok: true, name: name, phone: phone, nationalId: nationalId, qty: qty, colors: colors,
    purchase: purchase, konlaKanPlus: plus, slip: slip, idCard: idCard, requestId: requestId
  };
}

// "data:image/jpeg;base64,...." -> { mime, base64 } or null
function parseImage_(dataUrl) {
  var m = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(str_(dataUrl));
  if (!m) return null;
  if (m[2].length * 0.75 > MAX_FILE_BYTES) return null;
  return { mime: m[1], base64: m[2] };
}

function isAllowedHost_(value) {
  var host = str_(value).toLowerCase();
  if (!host) return false;
  return ALLOWED_HOSTS.indexOf(host) !== -1 || /\.workers\.dev$/.test(host);
}

// fetchJson(url, payload) -> parsed JSON; throws on non-2xx / network error.
function botGate_(body, secret, fetchJson) {
  if (str_(body && body.website)) return fail_("bot-honeypot", "ส่งข้อมูลไม่สำเร็จ");
  // Fail-open until TURNSTILE_SECRET is set (honeypot above still applies).
  if (!str_(secret)) return { ok: true };
  var token = str_(body && body["cf-turnstile-response"]);
  if (!token) return fail_("bot-no-token", "กรุณารอให้ระบบยืนยันว่าคุณไม่ใช่บอท แล้วลองอีกครั้ง");
  var verify;
  try {
    verify = fetchJson("https://challenges.cloudflare.com/turnstile/v0/siteverify", { secret: secret, response: token });
  } catch (e) {
    return fail_("bot-verify-unavailable", "ยืนยันตัวตนไม่สำเร็จ กรุณาลองใหม่อีกครั้ง");
  }
  if (!verify || verify.success !== true) {
    var codes = (verify && verify["error-codes"]) || [];
    if (codes.indexOf("timeout-or-duplicate") !== -1) return fail_("bot-token-expired", "การยืนยันหมดอายุ กรุณากดจองอีกครั้ง");
    return fail_("bot-token-rejected", "ยืนยันตัวตนไม่ผ่าน กรุณาลองใหม่อีกครั้ง");
  }
  if (!isAllowedHost_(verify.hostname)) return fail_("bot-bad-hostname", "ยืนยันตัวตนไม่ผ่าน");
  return { ok: true };
}

// rows: [{ status, qty }]. Units already in the queue, cancelled bookings excluded.
function unitsTaken_(rows) {
  return rows.reduce(function (sum, r) {
    return r.status === CANCELLED ? sum : sum + (Number(r.qty) || 0);
  }, 0);
}

// Queue position for a new booking of `qty` units, and how many of them get the gift.
function queueFor_(taken, qty) {
  return { queueFrom: taken + 1, queueTo: taken + qty, giftUnits: Math.max(0, Math.min(qty, GIFT_LIMIT - taken)) };
}

// ctx: { now: ms, cutoff: ms|NaN, closed: bool }
function closedReason_(ctx) {
  if (ctx.closed) return "closed";
  if (ctx.cutoff && ctx.now >= ctx.cutoff) return "cutoff";
  return null;
}

// Leading = + - @ would make the sheet run the cell as a formula.
function safeCell_(s) {
  return /^[=+\-@]/.test(s) ? "'" + s : s;
}

// ---------- Apps Script I/O ----------

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

function prop_(key) {
  return PropertiesService.getScriptProperties().getProperty(key);
}

function ctx_() {
  return { now: Date.now(), cutoff: new Date(prop_("CUTOFF_ISO") || "").getTime(), closed: prop_("CLOSED") === "true" };
}

function getSheet_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  return ss.getSheetByName(SHEET_NAME) || setup_(ss.insertSheet(SHEET_NAME));
}

function setup_(sheet) {
  sheet.getRange(1, 1, 1, HEADERS.length).setValues([HEADERS]).setFontWeight("bold");
  sheet.setFrozenRows(1);
  sheet.getRange("A2:A").setNumberFormat("yyyy-mm-dd hh:mm:ss");
  sheet.getRange("B2:F").setNumberFormat("@"); // keep the phone's and id's leading 0
  sheet.getRange("C2:C").setDataValidation(SpreadsheetApp.newDataValidation().requireValueInList(STATUSES, true).build());
  sheet.hideColumns(COL.requestId);
  // Live queue: sort the rows by time any way you like, cancelled rows drop out of the count.
  sheet.getRange("P1").setFormula(
    '={"คิวสะสม";MAP(A2:A,SCAN(0,SEQUENCE(ROWS(A2:A)),LAMBDA(acc,i,acc+IF(INDEX(C2:C,i)="' + CANCELLED + '",0,N(INDEX(G2:G,i))))),LAMBDA(t,q,IF(t="","",q)))}'
  );
  sheet.getRange("Q1").setFormula(
    '={"ได้ของแถม (คัน)";MAP(A2:A,C2:C,G2:G,P2:P,LAMBDA(t,s,n,q,IF(OR(t="",s="' + CANCELLED + '"),"",MAX(0,MIN(n,' + GIFT_LIMIT + '-(q-n))))))}'
  );
  return sheet;
}

function readRows_(sheet) {
  var last = sheet.getLastRow();
  if (last < 2) return [];
  return sheet.getRange(2, 1, last - 1, HEADERS.length).getValues().map(function (r) {
    return { code: String(r[COL.code - 1]), status: String(r[COL.status - 1]), qty: r[COL.qty - 1], requestId: String(r[COL.requestId - 1]) };
  });
}

function folder_() {
  var id = prop_("FOLDER_ID");
  if (id) return DriveApp.getFolderById(id);
  // Private to the script owner: share it with staff only (PDPA: ID cards).
  var f = DriveApp.createFolder("DECO RZ5 bookings (private)");
  PropertiesService.getScriptProperties().setProperty("FOLDER_ID", f.getId());
  return f;
}

function saveImage_(folder, img, name) {
  var ext = img.mime.split("/")[1].replace("jpeg", "jpg");
  return folder.createFile(Utilities.newBlob(Utilities.base64Decode(img.base64), img.mime, name + "." + ext)).getUrl();
}

function fetchJson_(url, payload) {
  var res = UrlFetchApp.fetch(url, { method: "post", contentType: "application/json", payload: JSON.stringify(payload), muteHttpExceptions: true });
  if (res.getResponseCode() >= 300) throw new Error("siteverify " + res.getResponseCode());
  return JSON.parse(res.getContentText());
}

function newCode_() {
  return "RZ5-" + Utilities.getUuid().replace(/-/g, "").slice(0, 6).toUpperCase();
}

function doGet() {
  try {
    var taken = unitsTaken_(readRows_(getSheet_()));
    var reason = closedReason_(ctx_());
    return json_({ ok: true, open: !reason, closedReason: reason, giftLeft: Math.max(0, GIFT_LIMIT - taken) });
  } catch (err) {
    return json_(fail_("server-error", "ระบบขัดข้อง กรุณาลองใหม่"));
  }
}

function doPost(e) {
  try {
    var body = JSON.parse((e && e.postData && e.postData.contents) || "{}");
    var gate = botGate_(body, prop_("TURNSTILE_SECRET"), fetchJson_);
    if (!gate.ok) return json_(gate);
    var input = validateInput_(body);
    if (!input.ok) return json_(input);
    if (closedReason_(ctx_())) return json_(fail_("closed", "ปิดรับจองแล้ว"));

    var sheet = getSheet_();
    var dup = findByRequest_(readRows_(sheet), input.requestId);
    if (dup) return json_(dup);

    // Files first, outside the lock: Drive is slow and a stray file is harmless.
    var code = newCode_();
    var folder = folder_();
    var slipUrl = saveImage_(folder, input.slip, code + "-slip");
    var idUrl = saveImage_(folder, input.idCard, code + "-idcard");

    var lock = LockService.getScriptLock();
    lock.waitLock(20000);
    try {
      var rows = readRows_(sheet);
      dup = findByRequest_(rows, input.requestId); // a retry that raced the first attempt
      if (dup) return json_(dup);
      var q = queueFor_(unitsTaken_(rows), input.qty);
      var row = sheet.getLastRow() + 1;
      sheet.getRange(row, 1, 1, HEADERS.length).setValues([[
        new Date(), code, STATUSES[0], safeCell_(input.name), input.phone, input.nationalId, input.qty,
        input.colors.join(", "), input.purchase, input.konlaKanPlus, input.qty * DEPOSIT, slipUrl, idUrl, "", input.requestId
      ]]);
      SpreadsheetApp.flush();
      return json_({ ok: true, bookingCode: code, amount: input.qty * DEPOSIT, queueFrom: q.queueFrom, queueTo: q.queueTo, giftUnits: q.giftUnits });
    } finally {
      lock.releaseLock();
    }
  } catch (err) {
    return json_(fail_("server-error", "ระบบขัดข้อง กรุณาลองใหม่"));
  }
}

// The original answer is not stored, so a retry gets the code only; the queue is in the sheet.
function findByRequest_(rows, requestId) {
  for (var i = 0; i < rows.length; i++) {
    if (rows[i].requestId === requestId) return { ok: true, bookingCode: rows[i].code, duplicate: true };
  }
  return null;
}
