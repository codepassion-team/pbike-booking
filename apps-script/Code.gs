// DECO RZ5 online booking backend: Google Apps Script Web App bound to the bookings sheet.
// Setup: apps-script/README.md. Keep COLORS / MAX_UNITS / DEPOSIT / GIFT_LIMIT in sync with src/lib/booking.ts.
//
// Two steps: POST action "book" creates the booking (status รอโอนเงิน, no queue yet) and returns a private token.
// POST action "slip" attaches the transfer slip; that moment gives the booking its queue number for the 300-unit gift.
// n8n (docs/n8n/pbike-send-email.json) polls GET ?mail=pending and emails the booking document link, then POSTs "mailed".

var SHEET_NAME = "Bookings";
var COLORS = ["ขาว", "เทา", "ดำ"];
var MAX_UNITS = 1;
var DEPOSIT = 1000;
var GIFT_LIMIT = 300;
var S = { unpaid: "รอโอนเงิน", review: "รอตรวจสลิป", ok: "ยืนยันแล้ว", bad: "สลิปไม่ผ่าน", cancelled: "ยกเลิก" };
var STATUSES = [S.unpaid, S.review, S.ok, S.bad, S.cancelled];
var ALLOWED_HOSTS = ["booking-pbike.c9n.co", "localhost"]; // plus *.workers.dev
var MAX_FILE_BYTES = 5 * 1024 * 1024;

// Column order is the contract with the sheet. R and S are formulas set by setup_().
var HEADERS = [
  "เวลาจอง", "รหัสจอง", "สถานะ", "ชื่อ-นามสกุล", "เบอร์", "อีเมล", "เลขบัตรประชาชน", "จำนวนคัน", "สี",
  "ซื้อสด/ผ่อน", "คนละคัน Plus", "ยอดโอน", "บัตรประชาชน", "เวลาแนบสลิป", "สลิป", "หมายเหตุ", "ส่งอีเมลเมื่อ", "requestId", "token"
];
var COL = {
  bookedAt: 1, code: 2, status: 3, name: 4, phone: 5, email: 6, nationalId: 7, qty: 8, color: 9, purchase: 10, plus: 11,
  amount: 12, slipAt: 14, slip: 15, emailedAt: 17, requestId: 18, token: 19
};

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

function normalizePhone_(s) {
  var p = str_(s).replace(/[\s-]/g, "");
  return p.length === 9 && p.charAt(0) !== "0" ? "0" + p : p; // a cell coerced to number lost its 0
}

function validateBooking_(b) {
  b = b || {};
  var name = str_(b.name);
  var phone = normalizePhone_(b.phone);
  var email = str_(b.email).toLowerCase();
  var nationalId = str_(b.nationalId).replace(/\D/g, "");
  var qty = Number(b.qty);
  var colors = Array.isArray(b.colors) ? b.colors.map(str_) : [];
  var purchase = str_(b.purchase);
  var plus = str_(b.konlaKanPlus);
  if (name.length < 2 || name.length > 100) return fail_("invalid-input", "กรุณากรอกชื่อ-นามสกุล");
  if (!/^0\d{9}$/.test(phone)) return fail_("invalid-input", "เบอร์โทรศัพท์ต้องเป็นตัวเลข 10 หลัก ขึ้นต้นด้วย 0");
  if (!emailOk_(email)) return fail_("invalid-input", "อีเมลไม่ถูกต้อง");
  if (!nationalIdOk_(nationalId)) return fail_("invalid-input", "เลขบัตรประชาชนไม่ถูกต้อง");
  if (!(qty >= 1 && qty <= MAX_UNITS && Math.floor(qty) === qty)) return fail_("invalid-input", "จำนวนคันไม่ถูกต้อง");
  if (colors.length !== qty || colors.some(function (c) { return COLORS.indexOf(c) === -1; })) return fail_("invalid-input", "กรุณาเลือกสีรถ");
  if (["ซื้อสด", "ผ่อน"].indexOf(purchase) === -1) return fail_("invalid-input", "กรุณาเลือกซื้อสดหรือผ่อน");
  if (["ใช้", "ไม่ใช้"].indexOf(plus) === -1) return fail_("invalid-input", "กรุณาเลือกว่าจะใช้สิทธิ์คนละคัน Plus หรือไม่");
  if (b.acceptTerms !== true || b.acceptPdpa !== true) return fail_("invalid-input", "กรุณายอมรับเงื่อนไขและการเก็บข้อมูล");
  var idCard = parseImage_(b.idCard);
  if (!idCard) return fail_("invalid-input", "กรุณาแนบรูปบัตรประชาชน (ไฟล์รูป ไม่เกิน 5MB)");
  var requestId = str_(b.requestId);
  if (!/^[\w-]{8,64}$/.test(requestId)) return fail_("invalid-input", "คำขอไม่ถูกต้อง กรุณาโหลดหน้าใหม่");
  return {
    ok: true, name: name, phone: phone, email: email, nationalId: nationalId, qty: qty, colors: colors,
    purchase: purchase, konlaKanPlus: plus, idCard: idCard, requestId: requestId
  };
}

function emailOk_(s) {
  return s.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s);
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

// A booking holds a queue place once its slip is in, until staff reject the slip or cancel.
function holdsQueue_(r) {
  return !!r.slipAt && r.status !== S.bad && r.status !== S.cancelled;
}

// rows: [{ status, qty, slipAt }]. Units already queued (ahead of a slip arriving now).
function unitsTaken_(rows) {
  return rows.reduce(function (sum, r) {
    return holdsQueue_(r) ? sum + (Number(r.qty) || 0) : sum;
  }, 0);
}

// Queue position of a row among queued rows, ordered by slip time.
function queueOf_(rows, row) {
  if (!holdsQueue_(row)) return null;
  var t = new Date(row.slipAt).getTime();
  var ahead = rows.reduce(function (sum, r) {
    return r !== row && holdsQueue_(r) && new Date(r.slipAt).getTime() < t ? sum + (Number(r.qty) || 0) : sum;
  }, 0);
  return { queueFrom: ahead + 1, queueTo: ahead + Number(row.qty), giftUnits: Math.max(0, Math.min(Number(row.qty), GIFT_LIMIT - ahead)) };
}

// What the customer may see about their own booking. No name, ID or phone.
function publicView_(rows, row) {
  var v = { ok: true, bookingCode: row.code, status: row.status, amount: Number(row.amount), color: row.color, token: row.token };
  v.canPay = row.status === S.unpaid || row.status === S.bad;
  var q = queueOf_(rows, row);
  if (q) { v.queueFrom = q.queueFrom; v.queueTo = q.queueTo; v.giftUnits = q.giftUnits; }
  return v;
}

// Everything the booking document shows. Token holders only, and only once the slip is in.
function docView_(rows, row) {
  var v = publicView_(rows, row);
  var id = row.nationalId;
  v.name = row.name;
  v.phone = row.phone;
  v.email = row.email;
  v.nationalId = id.slice(0, 1) + "-XXXX-XXXXX-" + id.slice(10, 12) + "-" + id.slice(12);
  v.qty = Number(row.qty);
  v.purchase = row.purchase;
  v.konlaKanPlus = row.plus;
  v.bookedAt = row.bookedAt;
  v.slipAt = row.slipAt;
  return v;
}

function needsMail_(r) {
  return holdsQueue_(r) && !!r.email && !!r.token && !r.emailedAt; // rows typed in by staff have no token, so no link to send
}

function keyOk_(given, expected) {
  return !!str_(expected) && str_(given) === str_(expected);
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

function findRow_(rows, key, value) {
  value = str_(value);
  if (!value) return null;
  for (var i = 0; i < rows.length; i++) if (rows[i][key] === value) return rows[i];
  return null;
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
  sheet.getRange("N2:N").setNumberFormat("yyyy-mm-dd hh:mm:ss");
  sheet.getRange("Q2:Q").setNumberFormat("yyyy-mm-dd hh:mm:ss");
  sheet.getRange("B2:G").setNumberFormat("@"); // keep the phone's and id's leading 0
  sheet.getRange("C2:C").setDataValidation(SpreadsheetApp.newDataValidation().requireValueInList(STATUSES, true).build());
  sheet.hideColumns(COL.requestId, 2);
  // Live queue by slip time; rows without a slip, rejected slips and cancellations hold no place.
  // ponytail: counts rows, not units — correct while MAX_UNITS is 1; switch to SUMIFS on column H if that changes.
  sheet.getRange("T1").setFormula(
    '={"คิว";MAP(N2:N,C2:C,LAMBDA(t,s,IF(OR(t="",s="' + S.bad + '",s="' + S.cancelled + '"),"",' +
    '1+COUNTIFS(N2:N,"<"&t,C2:C,"<>' + S.bad + '",C2:C,"<>' + S.cancelled + '"))))}'
  );
  sheet.getRange("U1").setFormula('={"ของแถม";MAP(T2:T,LAMBDA(q,IF(q="","",IF(q<=' + GIFT_LIMIT + ',"ได้","ไม่ได้"))))}');
  return sheet;
}

// The queue formulas in T/U fill every row of the sheet, so getLastRow() is always the bottom of the grid.
// The real last row is the last one with anything in the booking columns A..S.
function lastRow_(sheet) {
  var last = sheet.getLastRow();
  if (last < 2) return 1;
  var v = sheet.getRange(2, 1, last - 1, HEADERS.length).getValues();
  for (var i = v.length - 1; i >= 0; i--) if (v[i].some(function (c) { return c !== ""; })) return i + 2;
  return 1;
}

function readRows_(sheet) {
  var last = lastRow_(sheet);
  if (last < 2) return [];
  return sheet.getRange(2, 1, last - 1, HEADERS.length).getValues().map(function (r, i) {
    var c = function (k) { return r[COL[k] - 1]; };
    return {
      row: i + 2, code: String(c("code")), status: String(c("status")), name: String(c("name")), phone: normalizePhone_(c("phone")),
      email: str_(c("email")), nationalId: str_(c("nationalId")), qty: c("qty"), color: String(c("color")),
      purchase: String(c("purchase")), plus: String(c("plus")), amount: c("amount"), bookedAt: c("bookedAt"),
      slipAt: c("slipAt") || "", emailedAt: c("emailedAt") || "", requestId: String(c("requestId")), token: String(c("token"))
    };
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

// ID cards and slips each get their own subfolder, created on first use.
function subfolder_(name) {
  var root = folder_();
  var it = root.getFoldersByName(name);
  return it.hasNext() ? it.next() : root.createFolder(name);
}

function saveImage_(img, name, folderName) {
  var ext = img.mime.split("/")[1].replace("jpeg", "jpg");
  return subfolder_(folderName).createFile(Utilities.newBlob(Utilities.base64Decode(img.base64), img.mime, name + "." + ext)).getUrl();
}

function fetchJson_(url, payload) {
  var res = UrlFetchApp.fetch(url, { method: "post", contentType: "application/json", payload: JSON.stringify(payload), muteHttpExceptions: true });
  if (res.getResponseCode() >= 300) throw new Error("siteverify " + res.getResponseCode());
  return JSON.parse(res.getContentText());
}

function newCode_() {
  return "RZ5-" + Utilities.getUuid().replace(/-/g, "").slice(0, 6).toUpperCase();
}

// GET              -> { open, giftLeft }
// GET ?t=token     -> the customer's booking (from the private link)
// GET ?t=token&doc -> the booking document, once the slip is in
// GET ?code&phone  -> the same as ?t, for a customer who lost the link
// GET ?mail=pending&key -> n8n: bookings whose confirmation email is due
function doGet(e) {
  try {
    var p = (e && e.parameter) || {};
    var rows = readRows_(getSheet_());
    if (p.mail) {
      if (!keyOk_(p.key, prop_("N8N_KEY"))) return json_(fail_("forbidden", "forbidden"));
      return json_({ ok: true, data: rows.filter(needsMail_).map(function (r) { return docView_(rows, r); }) });
    }
    if (p.t && p.doc) {
      var d = findRow_(rows, "token", p.t);
      if (!d) return json_(fail_("not-found", "ไม่พบการจอง"));
      if (!holdsQueue_(d)) return json_(fail_("not-paid", "ดาวน์โหลดเอกสารได้หลังแนบสลิปการโอน"));
      return json_(docView_(rows, d));
    }
    if (p.t || p.code) {
      var row = p.t ? findRow_(rows, "token", p.t) : findRow_(rows, "code", str_(p.code).toUpperCase());
      if (!row || (!p.t && row.phone !== normalizePhone_(p.phone))) return json_(fail_("not-found", "ไม่พบการจอง กรุณาตรวจสอบรหัสจองและเบอร์โทรศัพท์"));
      return json_(publicView_(rows, row));
    }
    var reason = closedReason_(ctx_());
    return json_({ ok: true, open: !reason, closedReason: reason, giftLeft: Math.max(0, GIFT_LIMIT - unitsTaken_(rows)) });
  } catch (err) {
    return json_(fail_("server-error", "ระบบขัดข้อง กรุณาลองใหม่"));
  }
}

function doPost(e) {
  try {
    var body = JSON.parse((e && e.postData && e.postData.contents) || "{}");
    if (body.action === "slip") return json_(attachSlip_(body));
    if (body.action === "mailed") return json_(markMailed_(body, (e && e.parameter) || {}));
    return json_(book_(body));
  } catch (err) {
    return json_(fail_("server-error", "ระบบขัดข้อง กรุณาลองใหม่"));
  }
}

function book_(body) {
  var gate = botGate_(body, prop_("TURNSTILE_SECRET"), fetchJson_);
  if (!gate.ok) return gate;
  var input = validateBooking_(body);
  if (!input.ok) return input;
  if (closedReason_(ctx_())) return fail_("closed", "ปิดรับจองแล้ว");

  var sheet = getSheet_();
  var dup = findRow_(readRows_(sheet), "requestId", input.requestId);
  if (dup) return { ok: true, bookingCode: dup.code, token: dup.token };

  // File first, outside the lock: Drive is slow and a stray file is harmless.
  var code = newCode_();
  var idUrl = saveImage_(input.idCard, code + "-idcard", "บัตรประชาชน");
  var token = Utilities.getUuid().replace(/-/g, "") + Utilities.getUuid().replace(/-/g, "").slice(0, 8);

  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    dup = findRow_(readRows_(sheet), "requestId", input.requestId); // a retry that raced the first attempt
    if (dup) return { ok: true, bookingCode: dup.code, token: dup.token };
    sheet.getRange(lastRow_(sheet) + 1, 1, 1, HEADERS.length).setValues([[
      new Date(), code, S.unpaid, safeCell_(input.name), input.phone, safeCell_(input.email), input.nationalId, input.qty,
      input.colors.join(", "), input.purchase, input.konlaKanPlus, input.qty * DEPOSIT, idUrl, "", "", "", "", input.requestId, token
    ]]);
    SpreadsheetApp.flush();
    return { ok: true, bookingCode: code, token: token };
  } finally {
    lock.releaseLock();
  }
}

function attachSlip_(body) {
  if (str_(body.website)) return fail_("bot-honeypot", "ส่งข้อมูลไม่สำเร็จ");
  var slip = parseImage_(body.slip);
  if (!slip) return fail_("invalid-input", "กรุณาแนบสลิปการโอน (ไฟล์รูป ไม่เกิน 5MB)");
  var sheet = getSheet_();
  var row = findRow_(readRows_(sheet), "token", body.token);
  if (!row) return fail_("not-found", "ไม่พบการจอง กรุณาเปิดลิงก์จากหน้าจองอีกครั้ง");
  if (row.status !== S.unpaid && row.status !== S.bad) return fail_("not-payable", "การจองนี้แนบสลิปแล้ว");

  var slipUrl = saveImage_(slip, row.code + "-slip-" + Date.now(), "สลิป");
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var rows = readRows_(sheet);
    row = findRow_(rows, "token", body.token);
    if (row.status !== S.unpaid && row.status !== S.bad) return publicView_(rows, row); // double submit
    var now = new Date();
    sheet.getRange(row.row, COL.status).setValue(S.review);
    sheet.getRange(row.row, COL.slipAt, 1, 2).setValues([[now, slipUrl]]);
    SpreadsheetApp.flush();
    row.status = S.review;
    row.slipAt = now;
    return publicView_(rows, row);
  } finally {
    lock.releaseLock();
  }
}

// n8n reports the email it just sent: { action: "mailed", code }, key in the query string.
function markMailed_(body, query) {
  if (!keyOk_(query.key, prop_("N8N_KEY"))) return fail_("forbidden", "forbidden");
  var sheet = getSheet_();
  var row = findRow_(readRows_(sheet), "code", body.code);
  if (!row) return fail_("not-found", "not found");
  sheet.getRange(row.row, COL.emailedAt).setValue(new Date());
  return { ok: true };
}
