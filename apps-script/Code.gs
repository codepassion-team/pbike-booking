// DECO RZ5 online booking backend: Google Apps Script Web App bound to the bookings sheet.
// Setup: apps-script/README.md. Keep COLORS / MAX_UNITS / DEPOSIT / GIFT_LIMIT in sync with src/lib/booking.ts.
//
// One write: POST action "book" carries the form, the ID card and the transfer slip. The row is born paid
// (status รอตรวจสลิป) and that moment gives it its queue number for the 300-unit gift. The browser keeps step 1 in sessionStorage.
// n8n (docs/n8n/pbike-send-email.json) polls GET ?mail=pending and emails the booking document link, then POSTs "mailed".

var SHEET_NAME = "Bookings";
var COLORS = ["ขาว", "เทา", "ดำ"];
var MAX_UNITS = 1;
var DEPOSIT = 1000;
var GIFT_LIMIT = 300;
var RZ5 = "RZ5"; // any other model is typed in by the buyer and stays out of the RZ5 gift queue
var S = { review: "รอตรวจสลิป", ok: "ยืนยันแล้ว", bad: "สลิปไม่ผ่าน", cancelled: "ยกเลิก" };
var STATUSES = [S.review, S.ok, S.bad, S.cancelled];
var ALLOWED_HOSTS = ["booking-pbike.c9n.co", "localhost"]; // plus *.workers.dev
var MAX_FILE_BYTES = 5 * 1024 * 1024;
var SITE = "https://booking-pbike.c9n.co";
var MAX_PRINT = 1000; // the print job's tokens must fit one 100 KB cache entry
var PRINT_TTL = 1800; // seconds a print link stays alive
var NO_MAIL = "ไม่ส่ง"; // goes in "ส่งอีเมลเมื่อ" so a row never gets the confirmation email

// Column order is the contract with the sheet. R and S are formulas set by setup_().
var HEADERS = [
  "เวลาจอง", "รหัสจอง", "สถานะ", "ชื่อ-นามสกุล", "เบอร์", "อีเมล", "เลขบัตรประชาชน", "จำนวนคัน", "สี",
  "ซื้อสด/ผ่อน", "คนละคัน Plus", "ยอดโอน", "บัตรประชาชน", "เวลาแนบสลิป", "สลิป", "หมายเหตุ", "ส่งอีเมลเมื่อ", "requestId", "token"
]; // A..S. T..X are formulas or added later; lastRow_ scans A..S only
var COL = {
  bookedAt: 1, code: 2, status: 3, name: 4, phone: 5, email: 6, nationalId: 7, qty: 8, color: 9, purchase: 10, plus: 11,
  amount: 12, slipAt: 14, slip: 15, emailedAt: 17, requestId: 18, token: 19,
  model: 22, // V, after the T/U queue formulas; added later, so blank = RZ5
  docNo: 23, // W running document number; X is the link formula
  price: 25, subsidy: 26, extra: 27, gift: 28 // Y..AB what this buyer was quoted, frozen at booking; blank = old row
};
var READ_WIDTH = COL.gift;
var SNAP_HEADERS = ["ราคาปกติ", "เงินอุดหนุน", "ส่วนลดเพิ่ม", "ของแถม"];

// Staff-edited tabs. Columns are found by header name, so inserting one never shifts a price.
var CAT_SHEET = "รุ่นรถ";
var TEXT_SHEET = "ข้อความ";
var CAT_HEADERS = ["ยี่ห้อ", "รุ่น", "สี", "ราคาปกติ", "เงินอุดหนุน", "ส่วนลดเพิ่ม", "ของแถม", "ลิงก์แคตตาล็อก", "เปิด/ปิดขาย"];
var TEXT_HEADERS = ["หัวข้อ", "ข้อความ"];
var TEXT_TITLES = { docs: "เอกสารที่ต้องเตรียม", steps: "ขั้นตอนการใช้สิทธิ์" };
var RZ5_LABEL = "DECO RZ5";
var CLOSED_MODEL = "รุ่นนี้ปิดรับจองแล้ว หากโอนเงินแล้ว กรุณาติดต่อ 063-832-3868 พร้อมสลิป";
// First-run content of the รุ่นรถ tab: [brand, model, colours, price, subsidy, extra, catalogue link]. Prices of other models are unknown: blank.
var SEED = [
  ["DECO", "RZ5", COLORS.join(", "), 63900, 17000, ""]
].concat(
  [
    ["S45", "ขาว, เขียว, ดำ"],
    ["DX30", "ดำ, ขาว, แดง"],
    ["Bello", "ฟ้า, ขาว, ดำ"],
    ["Lanzo", "ขาว, เทา, ดำ, เหลือง, เขียว"],
    ["Purra", "เขียว, ขาว, เทา, น้ำตาลอ่อน, ม่วง"]
  ].reduce(function (a, m) {
    return a.concat([["DECO", m[0] + " Standard", m[1]], ["DECO", m[0] + " Plus", m[1]]]);
  }, []),
  [
    ["DECO", "Hannah", "แดง, ฟ้า, ขาว, ดำ, เทา"], ["DECO", "Luciano", "แดง, ขาว, เทา, ดำ, เขียว"], ["DECO", "G-5", "ขาว, เทา, ดำ, แดง"], ["DECO", "Susu", "เขียว, ฟ้า, แดง"],
    ["DECO", "Double Ace", "ขาว, แดง, น้ำเงิน, เขียว"], ["DECO", "Super Ace", "ขาว, แดง, น้ำเงิน, เขียว"],
    ["Yadea", "GT80-P", "เทา, แดง, ขาว"], ["Yadea", "GT80", "ขาว, เทาฟ้า, แดง"], ["Yadea", "OSTA", "ขาว, เทา, ดำ"], ["Yadea", "GS70", "ขาว, เทา, ดำ"], ["Yadea", "RS20-P", "ครีม, ดำด้าน, เทา, ขาว"],
    ["EM", "Legend Vintage", "ครีม, แดง, ดำ"], ["EM", "Legend Pro", "ขาว, เทา, ดำ, เขียว, ส้ม, ฟ้า, ขาว-ดำ, ดำ-เทา, เทา-ขาว"], ["EM", "Milano", "ดำ, ขาว, ขาว-ทอง, ขาว-ม่วง, ดำ-เขียว, ดำ-แดง, ขาว-ดำ"], ["EM", "Arena", "ส้ม-เทา, น้ำเงิน-ขาว, แดง-ดำ"], ["EM", "Owen Long Range", "ขาว, ขาว-น้ำเงิน, เขียว-ขาว"],
    ["Sagasonic", "Queen"], ["Sagasonic", "Duke", "ขาว, เขียว, เทา, ส้ม"], ["Sagasonic", "Baron", "ครีม, ขาว, ส้มแดง, เทา, เขียว"], ["Sagasonic", "SA-004Q", "เทา, ขาว, แดง, น้ำเงิน"], ["Sagasonic", "SA-002Q", "ขาว, น้ำตาลอ่อน, เทา, เขียว, ดำ, แดง"],
    // AJ EV promotion 4 Jan - 31 Mar 2570, from the dealer's price picture; colours from aj-ev.com product pages
    ["AJ EV", "NCV", "เทา, ขาว", 139990, 17000, 10000, "https://www.aj-ev.com/ncv.php"], ["AJ EV", "GODDESS", "ขาว, เทา, ดำ, น้ำเงิน", 69990, 17000, 10000, "https://www.aj-ev.com/goddess.php"],
    ["AJ EV", "BEATS", "ขาวมุก, แดง, น้ำเงิน, เงิน, ดำ, ฟ้า", 59990, 17000, 5000, "https://www.aj-ev.com/beats.php"], ["AJ EV", "TAURUS", "เขียว, แดง, ขาว, เทา", 44990, 17000, "", "https://www.aj-ev.com/taurus.php"]
  ]
);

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
  var model = str_(b.model) || RZ5; // a page cached from before the model field books RZ5
  var colors = Array.isArray(b.colors) ? b.colors.map(str_) : [];
  var purchase = str_(b.purchase);
  var plus = str_(b.konlaKanPlus);
  if (name.length < 2 || name.length > 100) return fail_("invalid-input", "กรุณากรอกชื่อ-นามสกุล");
  if (!/^0\d{9}$/.test(phone)) return fail_("invalid-input", "เบอร์โทรศัพท์ต้องเป็นตัวเลข 10 หลัก ขึ้นต้นด้วย 0");
  if (!emailOk_(email)) return fail_("invalid-input", "อีเมลไม่ถูกต้อง");
  if (!nationalIdOk_(nationalId)) return fail_("invalid-input", "เลขบัตรประชาชนไม่ถูกต้อง");
  if (!(qty >= 1 && qty <= MAX_UNITS && Math.floor(qty) === qty)) return fail_("invalid-input", "จำนวนคันไม่ถูกต้อง");
  if (model.length > 60) return fail_("invalid-input", "ชื่อรุ่นยาวเกินไป");
  // Which colours a model offers is pickModel_'s job: it needs the catalogue.
  if (colors.length !== qty || !colors.every(function (c) { return c.length >= 1 && c.length <= 40; })) return fail_("invalid-input", "กรุณาเลือกสีรถ");
  if (["ซื้อสด", "ผ่อน"].indexOf(purchase) === -1) return fail_("invalid-input", "กรุณาเลือกซื้อสดหรือผ่อน");
  if (["ใช้", "ไม่ใช้"].indexOf(plus) === -1) return fail_("invalid-input", "กรุณาเลือกว่าจะใช้สิทธิ์มอเตอร์ไซค์ช่วยไทยพลัสหรือไม่");
  if (b.acceptTerms !== true || b.acceptPdpa !== true) return fail_("invalid-input", "กรุณายอมรับเงื่อนไขและการเก็บข้อมูล");
  var idCard = parseImage_(b.idCard);
  if (!idCard) return fail_("invalid-input", "กรุณาแนบรูปบัตรประชาชน (ไฟล์รูป ไม่เกิน 5MB)");
  var slip = parseImage_(b.slip);
  if (!slip) return fail_("invalid-input", "กรุณาแนบสลิปการโอน (ไฟล์รูป ไม่เกิน 5MB)");
  var requestId = str_(b.requestId);
  if (!/^[\w-]{8,64}$/.test(requestId)) return fail_("invalid-input", "คำขอไม่ถูกต้อง กรุณาโหลดหน้าใหม่");
  return {
    ok: true, name: name, phone: phone, email: email, nationalId: nationalId, qty: qty, model: model, colors: colors,
    purchase: purchase, konlaKanPlus: plus, idCard: idCard, slip: slip, requestId: requestId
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

// Only RZ5 bookings line up for the 300-unit gift.
function inGiftQueue_(r) {
  return holdsQueue_(r) && (r.model || RZ5) === RZ5;
}

// rows: [{ status, qty, slipAt, model }]. Units already queued (ahead of a slip arriving now).
function unitsTaken_(rows) {
  return rows.reduce(function (sum, r) {
    return inGiftQueue_(r) ? sum + (Number(r.qty) || 0) : sum;
  }, 0);
}

// Queue position of a row among queued rows, ordered by slip time.
function queueOf_(rows, row) {
  if (!inGiftQueue_(row)) return null;
  var t = new Date(row.slipAt).getTime();
  var ahead = rows.reduce(function (sum, r) {
    return r !== row && inGiftQueue_(r) && new Date(r.slipAt).getTime() < t ? sum + (Number(r.qty) || 0) : sum;
  }, 0);
  return { queueFrom: ahead + 1, queueTo: ahead + Number(row.qty), giftUnits: Math.max(0, Math.min(Number(row.qty), GIFT_LIMIT - ahead)) };
}

// What the customer may see about their own booking. No name, ID or phone.
function publicView_(rows, row) {
  var v = { ok: true, bookingCode: row.code, status: row.status, amount: Number(row.amount) || 0, model: row.model || RZ5, color: row.color, token: row.token };
  var q = queueOf_(rows, row);
  if (q) { v.queueFrom = q.queueFrom; v.queueTo = q.queueTo; v.giftUnits = q.giftUnits; }
  return v;
}

// Everything the booking document shows. Token holders only, and only once the slip is in.
function docView_(rows, row, cat) {
  var v = publicView_(rows, row);
  var id = str_(row.nationalId).replace(/\D/g, ""); // staff type ids with dashes
  v.docNo = str_(row.docNo);
  v.name = row.name;
  v.phone = row.phone;
  v.email = row.email;
  v.nationalId = id.length === 13 ? id.slice(0, 1) + "-XXXX-XXXXX-" + id.slice(10, 12) + "-" + id.slice(12) : "-";
  v.qty = Number(row.qty) || 0;
  v.purchase = row.purchase;
  v.konlaKanPlus = row.plus;
  v.bookedAt = row.bookedAt;
  v.slipAt = row.slipAt;
  v.brand = brandOf_(cat, row.model);
  var p = priceOf_(row.price, row.subsidy, row.extra); // an old row, or a garbage cell, shows no price
  if (p) { v.price = p.price; v.subsidy = p.subsidy; v.extra = p.extra; }
  v.gift = str_(row.gift);
  return v;
}

// ---- model catalogue ----

// "63,900", "63,900 บาท", -17000 -> 63900 / 17000 (deductions are typed either way); anything else null.
function money_(v) {
  if (typeof v === "number") return isFinite(v) ? Math.abs(v) : null;
  var s = str_(v).replace(/,/g, "").replace(/\s*บาท$/, "");
  return /^-?\d+(\.\d+)?$/.test(s) ? Math.abs(Number(s)) : null;
}

// {price, subsidy, extra}, or null when there is no trustworthy price: never a wrong net. Blank deduction = 0.
function priceOf_(price, subsidy, extra) {
  var p = money_(price);
  var s = str_(subsidy) === "" ? 0 : money_(subsidy);
  var x = str_(extra) === "" ? 0 : money_(extra);
  if (p === null || p <= 0 || s === null || x === null || p - s - x <= 0) return null;
  return { price: p, subsidy: s, extra: x };
}

function norm_(s) {
  return str_(s).toLowerCase().replace(/\s+/g, "");
}

function labelOf_(brand, model) {
  return model.toLowerCase().replace(/\s+/g, " ").indexOf(brand.toLowerCase() + " ") === 0 ? model : brand + " " + model;
}

// Only an https link leaves the server; the page renders it as a plain anchor.
function linkOf_(v) {
  var s = str_(v);
  return s.length <= 2000 && /^https:\/\/[^\s"'<>]+$/.test(s) ? s : "";
}

// Sheet values (header row first) -> { models, brands }, or null when a header is missing.
function parseCatalogue_(values) {
  var head = ((values && values[0]) || []).map(str_);
  var at = CAT_HEADERS.map(function (h) { return head.indexOf(h); });
  if (at.some(function (i) { return i < 0; })) return null;
  var models = [];
  var brands = [];
  var seen = {};
  for (var i = 1; i < values.length; i++) {
    var cell = function (k) { return values[i][at[k]]; };
    var brand = str_(cell(0));
    var model = str_(cell(1));
    if (!brand || !model) continue;
    var label = labelOf_(brand, model);
    if (label.length > 60) continue; // validateBooking_ would refuse this id after the buyer has paid: never offer it
    var m = {
      id: norm_(label) === norm_(RZ5_LABEL) ? RZ5 : label, brand: brand, model: model,
      colors: str_(cell(2)).split(/[,\r\n]+/).map(str_).filter(function (c) { return c && c.length <= 40; }),
      gift: str_(cell(6)), link: linkOf_(cell(7)), open: str_(cell(8)).indexOf("ปิด") !== 0
    };
    var p = priceOf_(cell(3), cell(4), cell(5));
    if (p) { m.price = p.price; m.subsidy = p.subsidy; m.extra = p.extra; }
    if (brands.indexOf(brand) === -1) brands.push(brand);
    var key = norm_(m.id);
    if (!(key in seen)) { seen[key] = models.length; models.push(m); }
    else if (!models[seen[key]].open && m.open) models[seen[key]] = m;
  }
  return { models: models, brands: brands };
}

// By id or label, ignoring case and spaces.
function findModel_(cat, name) {
  if (!cat) return null;
  var n = norm_(name);
  for (var i = 0; i < cat.models.length; i++) {
    var m = cat.models[i];
    if (n === norm_(m.id) || n === norm_(labelOf_(m.brand, m.model))) return m;
  }
  return null;
}

// The brand is the longest tab brand that prefixes the stored model: old, closed and deleted models keep theirs.
function brandOf_(cat, model) {
  if (!cat) return "";
  var v = (str_(model) === RZ5 ? RZ5_LABEL : str_(model)).toLowerCase();
  var best = "";
  cat.brands.forEach(function (b) {
    if (v.indexOf(b.toLowerCase() + " ") === 0 && b.length > best.length) best = b;
  });
  return best;
}

// What model m costs this buyer: the deductions apply only to one who uses the subsidy. null = no price.
function quote_(m, plus) {
  if (m.price === undefined) return null;
  var use = plus === "ใช้";
  return { price: m.price, subsidy: use ? m.subsidy : 0, extra: use ? m.extra : 0 };
}

// Y..AB values to freeze on a row for model m.
function snapOf_(m, plus) {
  var q = quote_(m, plus);
  return { price: q ? q.price : "", subsidy: q ? q.subsidy : "", extra: q ? q.extra : "", gift: m.gift };
}

// Which model a booking is for, and what to freeze on its row. input: { model, colors, konlaKanPlus }.
function pickModel_(cat, input) {
  var m = findModel_(cat, input.model);
  if (m && !m.open) return fail_("model-closed", CLOSED_MODEL);
  var id = m ? m.id : (norm_(input.model) === norm_(RZ5) || norm_(input.model) === norm_(RZ5_LABEL) ? RZ5 : input.model);
  // No colour check, RZ5 included: by now the buyer has paid and /pay/ has no colour control. Colours are kept as typed
  // (typed models, old drafts, renamed tab colours); staff verify each row.
  return { ok: true, model: id, snap: m ? snapOf_(m, input.konlaKanPlus) : { price: "", subsidy: "", extra: "", gift: "" } };
}

function parseTexts_(values) {
  var out = { docs: "", steps: "" };
  (values || []).forEach(function (r) {
    var t = str_(r[0]);
    if (t === TEXT_TITLES.docs) out.docs = str_(r[1]);
    else if (t === TEXT_TITLES.steps) out.steps = str_(r[1]);
  });
  return out;
}

// Only booked-online rows (they always have a requestId) get the email: staff-typed rows get a token from the menu but no mail.
function needsMail_(r) {
  return holdsQueue_(r) && !!r.email && !!r.token && !!r.requestId && !r.emailedAt;
}

// ---- document numbers: PB-<BE yy><mm>-<seq>, one sequence per issue month (Bangkok) ----

function bangkok_(v) {
  if (v === "" || v == null) return null;
  var t = new Date(v).getTime();
  return isNaN(t) ? null : new Date(t + 7 * 3600000);
}

// Bangkok calendar day yyyy-mm-dd, "" when v is not a date.
function dayKey_(v) {
  var d = bangkok_(v);
  return d ? d.toISOString().slice(0, 10) : "";
}

// "PB-6912-0001" -> sortable number (month first, then sequence), null for anything else.
function docKey_(no) {
  var m = /^PB-(\d{4})-(\d+)$/.exec(str_(no));
  return m ? Number(m[1]) * 1e9 + Number(m[2]) : null;
}

// used: every number already issued, plus LAST_DOC_NO, so deleting the newest row never re-issues its number.
function nextDocNo_(used, now) {
  var d = bangkok_(now);
  var ym = String(d.getUTCFullYear() + 543).slice(2) + ("0" + (d.getUTCMonth() + 1)).slice(-2);
  var max = 0;
  used.forEach(function (u) {
    var m = /^PB-(\d{4})-(\d+)$/.exec(str_(u));
    if (m && m[1] === ym) max = Math.max(max, Number(m[2]));
  });
  return "PB-" + ym + "-" + ("000" + (max + 1)).slice(-Math.max(4, String(max + 1).length));
}

// What "ออกเลขที่ใบจอง" does. rows come from readRows_. Changes: [{ row, docNo, token ("" = keep), mute }].
// mute = write NO_MAIL first, so an older deployed version never emails a staff-typed customer. snap = Y..AB to write on that row.
function issuePlan_(rows, lastNo, now, newToken, cat) {
  var used = rows.map(function (r) { return r.docNo; }).concat([lastNo]);
  var changes = [];
  var skipped = 0;
  var last = str_(lastNo);
  rows.forEach(function (r) {
    if (r.docNo && r.token) return;
    if (!r.name && !r.phone && !r.slipAt) return; // an empty row
    if (!r.name || !holdsQueue_(r)) { skipped++; return; }
    var c = { row: r.row, docNo: r.docNo, token: "", mute: false };
    if (!r.docNo) { c.docNo = nextDocNo_(used, now); used.push(c.docNo); last = c.docNo; }
    if (!r.token) { c.token = newToken(); c.mute = !r.emailedAt; }
    // A typed row with no price of its own is quoted today's tab price for its plan; hand-typed Y..AB always wins.
    var m = !r.requestId && !str_(r.price) && !str_(r.subsidy) && !str_(r.extra) && !str_(r.gift) && ["ใช้", "ไม่ใช้"].indexOf(r.plus) !== -1 ? findModel_(cat, r.model) : null;
    if (m) c.snap = snapOf_(m, r.plus);
    changes.push(c);
  });
  return { changes: changes, skipped: skipped, last: last };
}

// Which rows a print request names -> { tokens, skipped, notFound, error? }. Order follows the sheet.
function selectForPrint_(rows, req) {
  req = req || {};
  var out = { tokens: [], skipped: 0, notFound: [] };
  var bad = function (msg) { out.error = msg; return out; };
  var pick;
  if (req.by === "all") {
    pick = function () { return true; };
  } else if (req.by === "date") {
    var f = str_(req.from), t = str_(req.to);
    if (!dayKey_(f) || !dayKey_(t) || f > t) return bad("ช่วงวันที่ไม่ถูกต้อง");
    pick = function (r) { var d = dayKey_(r.bookedAt) || dayKey_(r.slipAt); return d >= f && d <= t && d !== ""; };
  } else if (req.by === "number") {
    var a = docKey_(req.from), b = docKey_(req.to);
    if (a === null || b === null || a > b) return bad("ช่วงเลขที่ใบจองไม่ถูกต้อง (เช่น PB-6912-0001 ถึง PB-6912-0020)");
    pick = function (r) { var k = docKey_(r.docNo); return k !== null && k >= a && k <= b; };
  } else if (req.by === "list") {
    var items = str_(req.text).toUpperCase().split(/[\s,]+/).filter(Boolean);
    if (!items.length) return bad("กรุณาใส่เลขที่ใบจองหรือรหัสจองอย่างน้อย 1 รายการ");
    var seen = {};
    rows.forEach(function (r) { seen[str_(r.docNo).toUpperCase()] = seen[str_(r.code).toUpperCase()] = true; });
    out.notFound = items.filter(function (i) { return !seen[i]; });
    pick = function (r) { return items.indexOf(str_(r.docNo).toUpperCase()) !== -1 || items.indexOf(str_(r.code).toUpperCase()) !== -1; };
  } else if (req.by === "rows") {
    var nums = req.rows || [];
    pick = function (r) { return nums.indexOf(r.row) !== -1; };
  } else {
    return bad("เลือกวิธีเลือกใบจอง");
  }
  rows.forEach(function (r) {
    if (!pick(r)) return;
    if (r.token && holdsQueue_(r)) out.tokens.push(r.token); else out.skipped++;
  });
  if (!out.tokens.length) return bad("ไม่พบใบจองที่พิมพ์ได้ตามเงื่อนไขนี้");
  if (out.tokens.length > MAX_PRINT) return bad("เลือกได้ไม่เกิน " + MAX_PRINT + " ใบต่อครั้ง (เลือกได้ " + out.tokens.length + ") เลือกช่วงให้แคบลง");
  return out;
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
  var sheet = ss.getSheetByName(SHEET_NAME);
  if (!sheet) return setup_(ss.insertSheet(SHEET_NAME));
  if (prop_("CATALOGUE")) return sheet; // set last by setupCatalogue_: every later request costs one property read
  if (sheet.getRange(1, COL.model).getValue() !== "รุ่น") setupModel_(sheet); // sheets made before the model column
  if (!prop_("DOC_COLUMNS")) setupDoc_(sheet);
  setupCatalogue_(sheet);
  return sheet;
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
  setupModel_(sheet);
  setupDoc_(sheet);
  setupCatalogue_(sheet);
  return sheet;
}

// Y..AB (inserted after X, so staff notes move right) and the two staff-edited tabs. A tab is seeded only when it is
// missing or empty: staff edits are never overwritten. A tab staff delete later is not recreated (delete property CATALOGUE to get it back).
function setupCatalogue_(sheet) {
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    if (prop_("CATALOGUE")) return; // another request finished while we waited
    if (sheet.getMaxColumns() < COL.price || sheet.getRange(1, COL.price).getValue() !== SNAP_HEADERS[0]) {
      sheet.insertColumnsAfter(COL.docNo + 1, 4);
      sheet.getRange(1, COL.price, 1, 4).setValues([SNAP_HEADERS]).setFontWeight("bold");
    }
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var rows = SEED.map(function (r) { return [r[0], r[1], r[2] || "", r[3] || "", r[4] || "", r[5] || "", "", r[6] || "", "เปิด"]; });
    var cat = seedTab_(ss, CAT_SHEET, CAT_HEADERS, rows);
    if (cat) {
      cat.getRange("I2:I").setDataValidation(SpreadsheetApp.newDataValidation().requireValueInList(["เปิด", "ปิด"], true).build());
      cat.getRange("G2:G").setDataValidation(capRule_("G2", 200, 6));
    }
    var text = seedTab_(ss, TEXT_SHEET, TEXT_HEADERS, [[TEXT_TITLES.docs, ""], [TEXT_TITLES.steps, ""]]);
    if (text) text.getRange("B2:B3").setDataValidation(capRule_("B2", 600, 12));
    SpreadsheetApp.flush();
    PropertiesService.getScriptProperties().setProperty("CATALOGUE", "1");
  } finally {
    lock.releaseLock();
  }
}

// Creates the tab at the end when missing and writes header + rows when it is missing or empty. Returns the tab when it was seeded.
function seedTab_(ss, name, header, rows) {
  var tab = ss.getSheetByName(name);
  if (tab && tab.getLastRow() > 0) return null;
  if (!tab) tab = ss.insertSheet(name, ss.getNumSheets());
  tab.getRange(1, 1, rows.length + 1, header.length).setValues([header].concat(rows));
  tab.getRange(1, 1, 1, header.length).setFontWeight("bold");
  tab.setFrozenRows(1);
  return tab;
}

// Typing past the cap is refused; pasted text can still exceed it and may spill to page 2.
function capRule_(cell, chars, lines) {
  return SpreadsheetApp.newDataValidation()
    .requireFormulaSatisfied("=AND(LEN(" + cell + ")<=" + chars + ",LEN(" + cell + ")-LEN(SUBSTITUTE(" + cell + ",CHAR(10),\"\"))<" + lines + ")")
    .setAllowInvalid(false).setHelpText("ไม่เกิน " + chars + " ตัวอักษร " + lines + " บรรทัด (ใบจองพิมพ์ได้ 1 หน้า A4)").build();
}

// Columns W (running number) and X (link formula). Inserted, never overwritten: staff notes in W/X move right.
// The header check inside the lock settles two requests racing here; the property then stops any later check.
function setupDoc_(sheet) {
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    if (sheet.getMaxColumns() < COL.docNo || sheet.getRange(1, COL.docNo).getValue() !== "เลขที่ใบจอง") { // a tab trimmed to A..V has no column W to read
      sheet.insertColumnsAfter(COL.model, 2);
      sheet.getRange(1, COL.docNo).setValue("เลขที่ใบจอง").setFontWeight("bold");
      sheet.getRange(1, COL.docNo + 1).setFormula(
        '={"เอกสาร";ARRAYFORMULA(IF(S2:S="","",HYPERLINK("' + SITE + '/doc/#t="&S2:S,"เปิดเอกสาร")))}'
      );
      SpreadsheetApp.flush();
    }
    PropertiesService.getScriptProperties().setProperty("DOC_COLUMNS", "1");
  } finally {
    lock.releaseLock();
  }
}

// Column V holds the model; the queue in T/U counts RZ5 rows only (blank V = an RZ5 row from before V existed).
function setupModel_(sheet) {
  sheet.getRange(1, COL.model).setValue("รุ่น").setFontWeight("bold");
  // Live queue by slip time; rows without a slip, rejected slips, cancellations and other models hold no place.
  // ponytail: counts rows, not units — correct while MAX_UNITS is 1; switch to SUMIFS on column H if that changes.
  var held = 'N2:N,"<"&t,C2:C,"<>' + S.bad + '",C2:C,"<>' + S.cancelled + '"';
  sheet.getRange("T1").setFormula(
    '={"คิว";MAP(N2:N,C2:C,V2:V,LAMBDA(t,s,m,IF(OR(t="",s="' + S.bad + '",s="' + S.cancelled + '",AND(m<>"",m<>"' + RZ5 + '")),"",' +
    '1+COUNTIFS(' + held + ')-COUNTIFS(' + held + ',V2:V,"<>' + RZ5 + '",V2:V,"<>"))))}'
  );
  sheet.getRange("U1").setFormula('={"ของแถม";MAP(T2:T,LAMBDA(q,IF(q="","",IF(q<=' + GIFT_LIMIT + ',"ได้","ไม่ได้"))))}');
}

// The formulas in T/U/X fill every row of the sheet, so getLastRow() is always the bottom of the grid.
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
  return sheet.getRange(2, 1, last - 1, READ_WIDTH).getValues().map(function (r, i) {
    var c = function (k) { return r[COL[k] - 1]; };
    return {
      row: i + 2, code: String(c("code")), status: String(c("status")), name: String(c("name")), phone: normalizePhone_(c("phone")),
      email: str_(c("email")), nationalId: str_(c("nationalId")), qty: c("qty"), color: String(c("color")),
      purchase: String(c("purchase")), plus: String(c("plus")), amount: c("amount"), bookedAt: c("bookedAt"),
      slipAt: c("slipAt") || "", emailedAt: c("emailedAt") || "", requestId: String(c("requestId")), token: String(c("token")),
      model: str_(c("model")) || RZ5, docNo: str_(c("docNo")),
      price: c("price"), subsidy: c("subsidy"), extra: c("extra"), gift: str_(c("gift"))
    };
  });
}

// null = catalogue unavailable (tab missing, a header gone, any error): the form then falls back to typed models, never an error.
function readCatalogue_() {
  try {
    var tab = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(CAT_SHEET);
    return tab ? parseCatalogue_(tab.getDataRange().getValues()) : null;
  } catch (e) {
    return null;
  }
}

function readTexts_() {
  try {
    var tab = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(TEXT_SHEET);
    return parseTexts_(tab ? tab.getDataRange().getValues() : []);
  } catch (e) {
    return parseTexts_([]);
  }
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

function newToken_() {
  return Utilities.getUuid().replace(/-/g, "") + Utilities.getUuid().replace(/-/g, "").slice(0, 8);
}

// GET              -> { open, giftLeft, models, texts }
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
      var doc = docView_(rows, d, readCatalogue_());
      doc.texts = readTexts_();
      return json_(doc);
    }
    if (p.t || p.code) {
      var row = p.t ? findRow_(rows, "token", p.t) : findRow_(rows, "code", str_(p.code).toUpperCase());
      if (!row || !row.slipAt || (!p.t && row.phone !== normalizePhone_(p.phone))) return json_(fail_("not-found", "ไม่พบการจอง กรุณาตรวจสอบรหัสจองและเบอร์โทรศัพท์"));
      return json_(publicView_(rows, row));
    }
    var reason = closedReason_(ctx_());
    var models = readCatalogue_();
    return json_({
      ok: true, open: !reason, closedReason: reason, giftLeft: Math.max(0, GIFT_LIMIT - unitsTaken_(rows)),
      models: models ? models.models : null, texts: readTexts_()
    });
  } catch (err) {
    return json_(fail_("server-error", "ระบบขัดข้อง กรุณาลองใหม่"));
  }
}

function doPost(e) {
  try {
    var body = JSON.parse((e && e.postData && e.postData.contents) || "{}");
    if (body.action === "mailed") return json_(markMailed_(body, (e && e.parameter) || {}));
    if (body.action === "print") return json_(print_(body));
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
  // After the retry check: a saved booking must succeed again even if its model has closed since. Before Drive: no files for a refusal.
  var pick = pickModel_(readCatalogue_(), input);
  if (!pick.ok) return pick;

  // File first, outside the lock: Drive is slow and a stray file is harmless.
  var code = newCode_();
  var idUrl = saveImage_(input.idCard, code + "-idcard", "บัตรประชาชน");
  var slipUrl = saveImage_(input.slip, code + "-slip", "สลิป");
  var token = newToken_();

  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var rows = readRows_(sheet);
    dup = findRow_(rows, "requestId", input.requestId); // a retry that raced the first attempt
    if (dup) return { ok: true, bookingCode: dup.code, token: dup.token };
    var now = new Date();
    var docNo = nextDocNo_(rows.map(function (r) { return r.docNo; }).concat([prop_("LAST_DOC_NO")]), now);
    PropertiesService.getScriptProperties().setProperty("LAST_DOC_NO", docNo);
    var at = lastRow_(sheet) + 1;
    if (at > sheet.getMaxRows()) sheet.insertRowsAfter(sheet.getMaxRows(), 100); // writing past the grid throws and loses the booking
    sheet.getRange(at, COL.model, 1, 2).setValues([[safeCell_(pick.model), docNo]]);
    sheet.getRange(at, COL.price, 1, 4).setValues([[pick.snap.price, pick.snap.subsidy, pick.snap.extra, safeCell_(pick.snap.gift)]]); // X, the link formula, stays untouched
    sheet.getRange(at, 1, 1, HEADERS.length).setValues([[
      now, code, S.review, safeCell_(input.name), input.phone, safeCell_(input.email), input.nationalId, input.qty,
      input.colors.map(safeCell_).join(", "), input.purchase, input.konlaKanPlus, input.qty * DEPOSIT, idUrl, now, slipUrl, "", "", input.requestId, token
    ]]);
    SpreadsheetApp.flush();
    return { ok: true, bookingCode: code, token: token };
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

// ---------- back office menu (runs as the signed-in staff member, not the web app) ----------

function onOpen() {
  SpreadsheetApp.getUi().createMenu("ใบจอง")
    .addItem("ออกเลขที่ใบจอง", "issueDocNumbers")
    .addItem("พิมพ์ใบจอง", "showPrintPanel")
    .addToUi();
}

// Gives every eligible row a document number, and a token when it has none (staff-typed rows).
// One lock, bulk writes: customers booking online wait on the same lock (20 s at most).
function issueDocNumbers() {
  var sheet = getSheet_(); // before the lock: getSheet_ may take it too
  var props = PropertiesService.getScriptProperties();
  var cat = readCatalogue_(); // before the lock, like getSheet_
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  var plan;
  try {
    var rows = readRows_(sheet);
    plan = issuePlan_(rows, props.getProperty("LAST_DOC_NO") || "", new Date(), newToken_, cat);
    if (plan.changes.length) {
      if (plan.last) props.setProperty("LAST_DOC_NO", plan.last);
      var mute = plan.changes.filter(function (c) { return c.mute; }).map(function (c) { return "Q" + c.row; });
      if (mute.length) sheet.getRangeList(mute).setValue(NO_MAIL);
      SpreadsheetApp.flush(); // the mark lands before any token does
      var n = rows.length; // rows 2..last
      var tokens = sheet.getRange(2, COL.token, n, 1).getValues();
      var nos = sheet.getRange(2, COL.docNo, n, 1).getValues();
      plan.changes.forEach(function (c) {
        if (c.token) tokens[c.row - 2][0] = c.token;
        nos[c.row - 2][0] = c.docNo;
      });
      sheet.getRange(2, COL.token, n, 1).setValues(tokens);
      sheet.getRange(2, COL.docNo, n, 1).setValues(nos);
      // One row at a time: a Y..AB block write would rewrite the other rows' prices.
      plan.changes.forEach(function (c) {
        if (c.snap) sheet.getRange(c.row, COL.price, 1, 4).setValues([[c.snap.price, c.snap.subsidy, c.snap.extra, safeCell_(c.snap.gift)]]);
      });
      SpreadsheetApp.flush();
    }
  } finally {
    lock.releaseLock();
  }
  SpreadsheetApp.getUi().alert(
    plan.changes.length
      ? "ออกเลขที่/ลิงก์แล้ว " + plan.changes.length + " แถว" + (plan.skipped ? "\nข้าม " + plan.skipped + " แถว (ไม่มีชื่อ ไม่มีเวลาแนบสลิป หรือยกเลิก/สลิปไม่ผ่าน) แก้แล้วสั่งใหม่ได้" : "")
      : "ไม่มีแถวที่ต้องออกเลขที่" + (plan.skipped ? "\nข้าม " + plan.skipped + " แถว (ไม่มีชื่อ ไม่มีเวลาแนบสลิป หรือยกเลิก/สลิปไม่ผ่าน)" : "")
  );
}

function showPrintPanel() {
  getSheet_(); // first-run setup (Y..AB, the two tabs) happens here for the owner, not inside a buyer's request
  SpreadsheetApp.getUi().showSidebar(HtmlService.createHtmlOutput(sidebarHtml_()).setTitle("พิมพ์ใบจอง"));
}

// google.script.run target. Picks the rows, keeps only their tokens in the cache and hands back the print page link.
function printJob(req) {
  req = req || {};
  var sheet = getSheet_();
  if (req.by === "rows") {
    var active = SpreadsheetApp.getActiveSheet();
    if (!active || active.getName() !== SHEET_NAME) return fail_("invalid-input", "เปิดแท็บ Bookings แล้วเลือกแถวที่ต้องการก่อน");
    var last = lastRow_(sheet);
    var list = active.getActiveRangeList();
    var nums = [];
    (list ? list.getRanges() : []).forEach(function (rg) {
      for (var i = 0; i < rg.getNumRows(); i++) {
        var n = rg.getRow() + i;
        if (n > 1 && n <= last && !active.isRowHiddenByFilter(n)) nums.push(n);
      }
    });
    req = { by: "rows", rows: nums };
  }
  var sel = selectForPrint_(readRows_(sheet), req);
  if (sel.error) return fail_("invalid-input", sel.error);
  var ticket = Utilities.getUuid().replace(/-/g, "") + Utilities.getUuid().replace(/-/g, "");
  CacheService.getScriptCache().put("print:" + ticket, JSON.stringify(sel.tokens), PRINT_TTL);
  return { ok: true, url: SITE + "/print/#j=" + ticket, count: sel.tokens.length, skipped: sel.skipped, notFound: sel.notFound };
}

// POST { action: "print", ticket } from /print/. The documents are re-read now, so a row cancelled since the job is dropped.
function print_(body) {
  var raw = CacheService.getScriptCache().get("print:" + str_(body && body.ticket));
  if (!raw) return fail_("expired", "ลิงก์พิมพ์หมดอายุ กรุณาสั่งพิมพ์จากเมนูใบจองใน Sheet อีกครั้ง");
  var tokens = JSON.parse(raw);
  var rows = readRows_(getSheet_());
  var cat = readCatalogue_();
  var data = [];
  tokens.forEach(function (t) {
    var r = findRow_(rows, "token", t);
    if (!r || !holdsQueue_(r)) return;
    var v = docView_(rows, r, cat);
    delete v.token;
    data.push(v);
  });
  return { ok: true, data: data, texts: readTexts_() };
}

// Lives inside the light Google Sheets sidebar (300px), so it is light, unlike the dark booking site.
function sidebarHtml_() {
  return `<!DOCTYPE html><html lang="th"><head><base target="_top">
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Anuphan:wght@400;600&display=swap">
<style>
:root{color-scheme:light;--ink:#1b1f24;--soft:#56606b;--line:#cdd3da;--red:#d71920;--red-deep:#b5141a;--wash:#fdf2f2}
*{box-sizing:border-box}
[hidden]{display:none!important}
body{margin:0;padding:4px 16px 24px;font:14px/1.5 Anuphan,sans-serif;color:var(--ink);accent-color:var(--red)}
::selection{background:#f8cfd1}
p{margin:0;text-wrap:pretty}
fieldset{border:0;margin:0;padding:0;min-width:0}
legend{padding:0;margin-bottom:10px;font-weight:600;font-size:15px}
.ways{background:#fff;border:1px solid var(--line);border-radius:10px;overflow:hidden}
.way+.way{border-top:1px solid var(--line)}
.way:has(>.pick input:checked){background:var(--wash)}
.pick{display:grid;grid-template-columns:18px 1fr;gap:0 10px;padding:11px 12px;cursor:pointer}
.pick:hover{background:#f5f7f9}
.way:has(>.pick input:checked) .pick:hover{background:none}
.pick input{margin:2px 0 0;width:18px;height:18px}
.pick b{font-weight:600}
.pick small{grid-column:2}
small{font-size:12.5px;line-height:1.45;color:var(--soft)}
.more{padding:2px 12px 14px 40px;display:grid;grid-template-columns:minmax(0,1fr);gap:10px}
.more label{display:grid;gap:4px;font-size:13px}
input[type=date],input[type=text],textarea{width:100%;min-height:38px;padding:7px 10px;font:inherit;font-size:14px;color:inherit;background:#fff;border:1px solid #8b949e;border-radius:6px}
textarea{min-height:84px;resize:vertical}
::placeholder{color:#69727d;opacity:1}
.quick{display:flex;flex-wrap:wrap;gap:6px}
button,.go{font:inherit;cursor:pointer}
.quick button{padding:5px 10px;font-size:13px;color:inherit;background:#fff;border:1px solid #8b949e;border-radius:6px}
.quick button:hover{border-color:var(--ink)}
.quick button[aria-pressed=true]{color:var(--red-deep);font-weight:600;border-color:var(--red)}
.go{display:block;width:100%;margin-top:14px;padding:11px 14px;font-weight:600;font-size:15px;text-align:center;text-decoration:none;color:#fff;background:var(--red);border:0;border-radius:8px}
.go:hover{background:var(--red-deep)}
.go:disabled{cursor:progress;background:#6b737c}
:is(button,a,input,textarea):focus-visible{outline:2px solid var(--red-deep);outline-offset:2px}
#out{display:grid;gap:4px}
#out:not(:empty){margin-top:16px}
#out strong{font-size:18px;font-weight:600}
.err{color:#a3141a}
.again{display:block;margin:10px auto 0;padding:6px 10px;color:var(--ink);background:none;border:0;text-decoration:underline;text-underline-offset:3px}
</style></head><body>
<form id="f">
<fieldset><legend>จะพิมพ์ใบจองไหนบ้าง</legend><div class="ways">
<div class="way"><label class="pick"><input type="radio" name="by" value="date" checked><b>ตามวันที่จอง</b></label>
<div class="more"><div class="quick" role="group" aria-label="ช่วงวันที่ลัด"><button type="button" data-days="0">วันนี้</button><button type="button" data-days="6">7 วันล่าสุด</button><button type="button" data-days="month">เดือนนี้</button></div>
<label>ตั้งแต่วันที่<input type="date" id="from" required></label><label>ถึงวันที่<input type="date" id="to" required></label></div></div>
<div class="way"><label class="pick"><input type="radio" name="by" value="number"><b>ตามช่วงเลขที่ใบจอง</b></label>
<div class="more"><label>จากเลขที่<input type="text" id="nfrom" placeholder="PB-6912-0001" autocomplete="off" required></label><label>ถึงเลขที่<input type="text" id="nto" placeholder="PB-6912-0020" autocomplete="off" required></label></div></div>
<div class="way"><label class="pick"><input type="radio" name="by" value="list"><b>ระบุทีละใบ</b></label>
<div class="more"><label for="text">เลขที่ใบจอง หรือรหัสจอง</label><textarea id="text" placeholder="PB-6912-0001&#10;RZ5-90769C" aria-describedby="text-hint" required></textarea><small id="text-hint">ใส่ได้หลายใบ บรรทัดละใบ หรือคั่นด้วยเว้นวรรค</small></div></div>
<div class="way"><label class="pick"><input type="radio" name="by" value="rows"><b>แถวที่เลือกในตาราง</b></label>
<div class="more"><small>ลากเลือกแถวในแท็บ Bookings ก่อน แล้วกดเตรียมใบจอง</small></div></div>
<div class="way"><label class="pick"><input type="radio" name="by" value="all"><b>ทั้งหมด</b></label></div>
</div></fieldset>
<button type="submit" class="go" id="go">เตรียมใบจอง</button>
</form>
<div id="out" role="status"></div>
<div id="done" hidden><a class="go" id="open" target="_blank" rel="noopener"></a><button type="button" class="again" id="again">เลือกใบจองใหม่</button></div>
<script>
var $=function(i){return document.getElementById(i)},f=$("f"),out=$("out"),go=$("go"),done=$("done"),run=0;
function add(t,tag,cls){var e=document.createElement(tag||"p");e.textContent=t;e.className=cls||"";out.appendChild(e)}
function reset(){run++;out.textContent="";done.hidden=true;go.hidden=false;go.disabled=false;go.textContent="เตรียมใบจอง"}
function fail(t){reset();add(t,"p","err")}
function day(d){return d.getFullYear()+"-"+("0"+(d.getMonth()+1)).slice(-2)+"-"+("0"+d.getDate()).slice(-2)}
function quick(b){var d=new Date();$("to").value=day(d);if(b.dataset.days==="month")d.setDate(1);else d.setDate(d.getDate()-Number(b.dataset.days));$("from").value=day(d);mark(b)}
function mark(b){document.querySelectorAll(".quick button").forEach(function(x){x.setAttribute("aria-pressed",String(x===b))})}
function show(){f.querySelectorAll(".way").forEach(function(w){var on=w.querySelector("[name=by]").checked,m=w.querySelector(".more");if(!m)return;m.hidden=!on;m.querySelectorAll("input,textarea").forEach(function(i){i.disabled=!on})})}
f.addEventListener("click",function(e){var b=e.target.closest("[data-days]");if(b){quick(b);reset()}});
f.addEventListener("input",function(e){if(e.target.type==="date")mark(null);if(e.target.name==="by")show();reset()});
$("again").addEventListener("click",function(){reset();f.querySelector("[name=by]:checked").focus()});
f.addEventListener("submit",function(e){e.preventDefault();
var by=f.elements.by.value,v=function(i){return $(i).value.trim()};
var req=by==="date"?{by:by,from:v("from"),to:v("to")}:by==="number"?{by:by,from:v("nfrom").toUpperCase(),to:v("nto").toUpperCase()}:by==="list"?{by:by,text:v("text")}:{by:by};
reset();var mine=run;go.disabled=true;go.textContent="กำลังรวบรวมใบจอง…";
google.script.run.withSuccessHandler(function(r){if(mine!==run)return;
if(!r||!r.ok)return fail(r&&r.message||"เตรียมใบจองไม่สำเร็จ ลองกดอีกครั้ง");
go.hidden=true;add("พร้อมพิมพ์ "+r.count+" ใบ","strong");
if(r.skipped)add("ไม่รวม "+r.skipped+" ใบที่ยกเลิก สลิปไม่ผ่าน หรือยังไม่ได้ออกเลขที่");
if(r.notFound&&r.notFound.length)add("ไม่พบ: "+r.notFound.join(", "),"p","err");
add("เลือกพิมพ์ตารางสรุปหรือใบจองได้ในหน้าถัดไป ลิงก์ใช้ได้ 30 นาที","small");
$("open").href=r.url;$("open").textContent="เปิดหน้าพิมพ์";done.hidden=false;$("open").focus()
}).withFailureHandler(function(e){if(mine!==run)return;var m=String(e&&e.message||e);
fail(/PERMISSION_DENIED|permission|สิทธิ์/i.test(m)?"Google ไม่ให้สิทธิ์บัญชีนี้ ถ้าล็อกอินหลายบัญชีอยู่ ให้เปิด Sheet ในหน้าต่างที่ล็อกอินบัญชีเดียวแล้วลองใหม่":"เตรียมใบจองไม่สำเร็จ ลองกดอีกครั้ง ("+m+")")
}).printJob(req)});
show();quick(f.querySelector('[data-days="6"]'));
</script></body></html>`;
}
