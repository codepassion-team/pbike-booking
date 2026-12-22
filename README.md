# จอง DECO RZ5 ออนไลน์ (P-Bike EV)

ระบบจอง DECO RZ5 ค่าจอง 1,000 บาท (1 คัน/การจอง) แบ่ง 2 ขั้น: `/` กรอกข้อมูล + รูปบัตร (เก็บในเบราว์เซอร์ ยังไม่ส่งอะไร) → `/pay/` สแกน QR บริษัท กรอกยอดเอง + แนบสลิป + กดยืนยัน (ส่งครั้งเดียว สร้างแถว `รอตรวจสลิป`) → ได้คิว และดูสถานะได้ตลอดจากลิงก์ส่วนตัว หรือ `/status/` (รหัสจอง + เบอร์)
Astro (static) + Cloudflare Workers Static Assets + Google Apps Script เป็น backend (Sheet + Drive) โครงเดียวกับ `movie-school`

หน้า `/print/#j=<ticket>` สำหรับพนักงาน: พิมพ์ใบจองหลายใบพร้อมตารางสรุป เปิดจากเมนู "ใบจอง → พิมพ์ใบจอง" ใน Sheet เท่านั้น (ดู `apps-script/README.md`)

## รัน / build

```sh
bun install
bun run dev      # ไม่ตั้ง PUBLIC_BOOKING_API_URL = ใช้ mock API ในเครื่อง (ไม่เข้า production bundle)
bun test && bun run check
bun run build    # production: ต้องมี PUBLIC_TURNSTILE_SITE_KEY ไม่งั้น build fail (ตั้งใจ)
bun run preview  # wrangler dev เสิร์ฟ dist/
```

## Environment (build variables ใน Cloudflare Workers Builds)

| ตัวแปร | ความหมาย | production |
| --- | --- | --- |
| `PUBLIC_BOOKING_API_URL` | URL ของ Apps Script Web App (ลงท้าย `/exec`) ไม่ตั้ง = หน้าเว็บขึ้น "ระบบจองยังไม่พร้อม" | ควรมี |
| `PUBLIC_TURNSTILE_SITE_KEY` | site key ของ Cloudflare Turnstile dev ใช้ test key ที่ผ่านเสมอ | ต้องมี |

QR รับเงินคือรูป `public/pay-qr.png` (QR คงที่ของบริษัท ใส่ยอดไม่ได้ ลูกค้ากรอกยอดเอง) เปลี่ยนบัญชี = เปลี่ยนไฟล์นี้

## รุ่นรถ ราคา และข้อความ

รุ่น สี ราคา ของแถม และลิงก์แคตตาล็อกอยู่ใน Sheet แท็บ `รุ่นรถ` (ข้อความเอกสารที่ต้องเตรียม/ขั้นตอนใช้สิทธิ์อยู่ในแท็บ `ข้อความ`) เว็บอ่านผ่าน web app จึงเปลี่ยนได้โดยไม่ deploy ดู [apps-script/README.md](apps-script/README.md) ถ้าโหลดแท็บไม่ได้ ฟอร์มยังจองได้ด้วยตัวเลือก "ยี่ห้อ/รุ่นอื่น (กรอกเอง)"

- เพิ่มโลโก้ยี่ห้อบนใบจอง: ใส่ไฟล์ใน `public/` แล้วเพิ่ม 1 บรรทัดใน `BRAND_LOGOS` (`src/lib/booking.ts`) ยี่ห้อที่ไม่มีโลโก้พิมพ์เป็นชื่อ
- dev mock: เปิด `/?mock=<ค่า>` ได้แก่ `nocat` (ไม่มีแคตตาล็อก) `slow` (สถานะช้า 5 วินาที) `closed` (ทุกรุ่นปิดขาย) `blank` (ไม่มีข้อความ) `long` (ข้อความและของแถมยาวเต็มเพดาน) ใบจอง `/doc/#t=` ใช้ token `old` (ไม่มีราคา) `aj` (AJ EV BEATS ใช้สิทธิ์) `yadea` (ยี่ห้อไม่มีโลโก้) และ `/print/#j=5` ผสมหลายยี่ห้อ

## ค่าที่ยังรอลูกค้ายืนยัน

อยู่ใน `src/lib/booking.ts` (สี, จำนวนคันสูงสุด, ค่าจอง, 300 คันแรก) แก้แล้วต้องแก้ค่าเดียวกันใน `apps-script/Code.gs` ด้วย `bun test` จะ fail ถ้าสองไฟล์ไม่ตรงกัน

## Turnstile

- หน้าเว็บ: widget + honeypot + submit guard (มีแล้ว)
- ฝั่ง server: `botGate_` ใน `Code.gs` ตรวจ siteverify และ hostname **ทำงานเมื่อตั้ง `TURNSTILE_SECRET` แล้วเท่านั้น** ก่อนหน้านั้นเหลือแค่ honeypot + validation
- ลำดับ: สร้าง widget (hostnames = โดเมนจริง, `localhost`) → ตั้ง site key แล้ว deploy เว็บให้เสร็จ → จึงตั้ง `TURNSTILE_SECRET` ใน Script Properties → เพิ่มโดเมนจริงใน `ALLOWED_HOSTS` ของ `Code.gs`

## Backend

ดู [apps-script/README.md](apps-script/README.md)

## ยังไม่ได้ทำ (เพิ่มเมื่อได้สิทธิ์ LINE OA)

- LIFF: เปิดฟอร์มนี้ใน LINE และเก็บ LINE userId
- ส่งข้อความ LINE ยืนยันเมื่อแอดมินเปลี่ยนสถานะเป็น "ยืนยันแล้ว"
- Rich menu: รูปอยู่ที่ `src/assets/poster.jpg` (1216×819) แบ่งปุ่ม "แตะจองออนไลน์" (เปิดฟอร์ม) / "สอบถามรายละเอียด" (ส่งข้อความเข้าแชท)
- ตรวจสลิปอัตโนมัติ (SlipOK/EasySlip) ตอนนี้แอดมินตรวจเองใน Sheet
