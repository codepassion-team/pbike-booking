# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Thai buyers of the DECO RZ5 electric motorcycle who saw the Motor Expo 2026 promotion (LINE OA @P-bike-eV, Facebook) and want the expo price without going to the expo. They book on a phone, usually inside the LINE or Facebook in-app browser, and pay the deposit from a Thai banking app.

P-Bike staff are the second audience: they verify slips and ID cards in the Google Sheet behind the form.

## Product Purpose

Replace booking by chat (customer sends slip and details in Facebook/LINE chat, staff type it up) with one form: details, colour per unit, deposit by static QR with the amount typed by the customer, slip and ID card upload. Success = a booking row the staff can verify without asking the customer anything, and a booking code the customer can keep (the queue number stays staff-only in the Sheet; customers read it as a booking-rights number).

## Operating Context

- Deposit 1,000 THB per unit, deducted at delivery. One unit per booking (confirmed); more than one model may come later (unconfirmed).
- Two steps: details (browser only) then pay (QR + slip), one POST creates the row as รอตรวจสลิป. Customers return by private link or booking code + phone.
- First 300 units get a 4,000 THB gift, queued by slip time (unpaid, rejected and cancelled bookings hold no place). The count is shown live.
- Price 46,900 THB applies only with the government "คนละคัน Plus" 17,000 THB subsidy (launch price 63,900 THB).
- Delivery date follows the company's production plan (assembled in Thailand, tied to the government scheme).
- Staff work the Sheet: status `รอตรวจสลิป / ยืนยันแล้ว / สลิปไม่ผ่าน / ยกเลิก`.

## Capabilities and Constraints

- Astro static site on Cloudflare Workers; Google Apps Script backend writing to Sheets and Drive.
- Static company QR (public/pay-qr.png); the amount cannot be embedded, so the page tells the customer to type it in the bank app.
- Colours: Glacier White (ขาว), Misty Gray (เทา), Obsidian Black (ดำ).
- ID card images are personal data (PDPA): explicit consent checkbox, private Drive folder.
- Undecided: production domain, LIFF/LINE messaging, refund policy if the subsidy is not granted.

## Brand Commitments

- Seller: บริษัท พี-ไบค์ จำกัด (P-BIKE CO., Ltd.), brand P-Bike EV, model DECO RZ5. Contacts 063-832-3868, 061-603-2888, LINE @P-bike-eV.
- Promotion poster (`src/assets/poster.jpg`): dark garage photography, platinum DECO RZ5 wordmark with red "5", racing red accents.
- Thai copy throughout; every promotional figure keeps its asterisk and its condition.

## Evidence on Hand

- Poster with the official promotion figures (`src/assets/poster.jpg`). No product photos, logos or testimonials beyond it; do not invent any.

## Product Principles

- The customer must never wonder how much to transfer or where: the amount and QR always match the unit count.
- Every promotional number carries its condition; no claim without its asterisk.
- Collect exactly what staff need to verify a booking, nothing more.
- Booking is honest about scarcity: the gift counter is live data, never a fixed number.
