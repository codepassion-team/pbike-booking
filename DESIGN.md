---
name: P-Bike EV · DECO RZ5 Booking
description: A dark dealership order sheet for booking the DECO RZ5 on a phone.
colors:
  obsidian: "#080a0c"
  gunmetal: "#121518"
  gunmetal-2: "#1e2227"
  field: "#16191d"
  rule: "#262b32"
  rule-strong: "#3a414a"
  platinum: "#e8e8e8"
  steel: "#a4abb3"
  steel-dim: "#8a929b"
  red: "#d71920"
  red-hi: "#ee2a31"
  red-ink: "#ff6b70"
  red-wash: "#2a0d0f"
  ok: "#8fd8ad"
typography:
  display:
    fontFamily: "Bai Jamjuree, Anuphan, system-ui, sans-serif"
    fontSize: "clamp(2.6rem, 13vw, 3.4rem)"
    fontWeight: 700
    lineHeight: 0.95
    letterSpacing: "-0.01em"
  numeral:
    fontFamily: "Bai Jamjuree, Anuphan, system-ui, sans-serif"
    fontSize: "2.1rem"
    fontWeight: 700
    lineHeight: 1
  headline:
    fontFamily: "Bai Jamjuree, Anuphan, system-ui, sans-serif"
    fontSize: "1.6rem"
    fontWeight: 700
    lineHeight: 1.2
    letterSpacing: "-0.01em"
  title:
    fontFamily: "Bai Jamjuree, Anuphan, system-ui, sans-serif"
    fontSize: "1.1rem"
    fontWeight: 700
  body:
    fontFamily: "Anuphan, system-ui, sans-serif"
    fontSize: "16px"
    fontWeight: 400
    lineHeight: 1.6
    fontFeature: "tnum"
  label:
    fontFamily: "Anuphan, system-ui, sans-serif"
    fontSize: "0.95rem"
    fontWeight: 600
  caption:
    fontFamily: "Anuphan, system-ui, sans-serif"
    fontSize: "0.8rem"
    fontWeight: 400
    lineHeight: 1.5
rounded:
  inner: "4px"
  sm: "6px"
  md: "10px"
  pill: "999px"
spacing:
  xs: "8px"
  sm: "12px"
  gutter: "16px"
  card: "18px"
  column: "560px"
components:
  button-primary:
    backgroundColor: "{colors.red}"
    textColor: "#ffffff"
    typography: "{typography.title}"
    rounded: "{rounded.md}"
    padding: "14px 16px"
    width: "100%"
  button-primary-hover:
    backgroundColor: "{colors.red-hi}"
  button-primary-disabled:
    backgroundColor: "#4a1d20"
    textColor: "#c9a0a2"
  input-text:
    backgroundColor: "{colors.field}"
    textColor: "{colors.platinum}"
    typography: "{typography.body}"
    rounded: "{rounded.sm}"
    padding: "12px 14px"
  segmented-option:
    backgroundColor: "{colors.gunmetal}"
    textColor: "{colors.platinum}"
    rounded: "{rounded.inner}"
    padding: "10px 8px"
  segmented-option-selected:
    backgroundColor: "{colors.red}"
    textColor: "#ffffff"
  color-chip:
    backgroundColor: "{colors.field}"
    textColor: "{colors.platinum}"
    rounded: "{rounded.sm}"
    padding: "12px 6px 10px"
  color-chip-selected:
    backgroundColor: "{colors.red-wash}"
  section-card:
    backgroundColor: "{colors.gunmetal}"
    rounded: "{rounded.md}"
    padding: "18px 16px 20px"
  step-badge:
    textColor: "{colors.platinum}"
    rounded: "{rounded.sm}"
    size: "24px"
  payment-panel:
    backgroundColor: "{colors.obsidian}"
    rounded: "{rounded.md}"
    padding: "16px 12px"
  perk-chip:
    textColor: "{colors.platinum}"
    rounded: "{rounded.sm}"
    padding: "4px 9px"
---

# Design System: P-Bike EV · DECO RZ5 Booking

## Overview

**Creative North Star: "The Showroom Order Sheet"**

This is the paper a salesperson fills in at the dealership counter, rebuilt as one dark column on a phone. It is not a promo poster. The ground is near-black obsidian, sections sit on gunmetal cards edged with hairlines, and the type is platinum. The buyer works through it top to bottom: who you are, which bike and colour, what to transfer, then proof. Density is calm and single-column, never more than 560px wide, built for the LINE and Facebook in-app browsers where nearly all traffic arrives.

Racing red comes from the promotion poster. As a fill it does two jobs only: the current selection and the one primary action. As decoration it appears only as small marks: the red "5" in the wordmark and the short rule under the title. Everything else stays neutral. Numbers carry the weight. Price, deposit amount, remaining gifts and the booking code are set in the squared Bai Jamjuree face with tabular figures, so the figures read as a spec sheet rather than as sales copy.

The world is dark-only (`color-scheme: dark`). Depth comes from tone and hairlines, not shadows. The only real lift belongs to the white QR plate and the primary button.

**Key Characteristics:**
- One dark column, 560px max, 16px gutters, cards stacked 16px apart.
- Red fills are reserved for live state, selection and the single primary action; decorative red stays at the size of a small mark.
- Squared technical display face for headings and every important number; Anuphan for Thai body.
- Sharp-but-softened corners: 4px inner, 6px controls, 10px containers.
- Hairline borders everywhere; tone steps instead of shadows.

## Colors

A near-monochrome cold graphite ramp with one racing-red accent and one quiet success green.

### Primary
- **Racing Red** (`red`): selected segmented options, the selected colour chip's border and inner ring, the form title's short rule, the browser accent colour and text selection, and the primary button fill. White text on it (5.0:1).
- **Ignition Red** (`red-hi`): the primary button on hover and every focus outline (2px, offset 2px).
- **Signal Pink-Red** (`red-ink`): red as text on dark, such as the hero price, the payment tag, error messages, invalid-input borders and the gift icon (5.6:1 on gunmetal).
- **Ember Wash** (`red-wash`): the selected colour chip's fill. It is the only tinted surface.

### Secondary
- **Pit-Lane Green** (`ok`): confirmation only, such as an attached-file icon and the success page's gift note. It never fills a surface.

### Neutral
- **Obsidian** (`obsidian`): page ground, the payment panel and the booking-code plate, so they read as recessed wells inside cards.
- **Gunmetal** (`gunmetal`) and **Gunmetal Light** (`gunmetal-2`): card surfaces. Each card runs a gradient from Gunmetal Light down into Gunmetal over its first 140px. Unselected segmented options sit on Gunmetal.
- **Field** (`field`): input wells, the segmented-control track, colour chips and upload drop zones.
- **Hairline** (`rule`) and **Hairline Strong** (`rule-strong`): every border. Strong is the hover state and the edge for recessed panels.
- **Platinum** (`platinum`): primary text.
- **Steel** (`steel`): secondary text, helper captions and footers (8.1:1 on gunmetal).
- **Steel Dim** (`steel-dim`): placeholders and drop-zone hover borders only (5.6:1 on field).

### Named Rules
**The Live-or-Chosen Rule.** A red fill or red border appears only where something is chosen (selection) or the next action (submit). Decorative red is limited to small marks: the wordmark "5" and the 28×3px rule under the title. Promotion perks are neutral chips, never red. Labels and badges stay neutral, and section step numbers are outlined, never red.

**The Tone-Not-Tint Rule.** Surfaces step through obsidian, field and gunmetal. Ember Wash is the only coloured surface and stays reserved for selection.

## Typography

**Display Font:** Bai Jamjuree (with Anuphan, system-ui)
**Body Font:** Anuphan (with system-ui)

**Character:** Bai Jamjuree's squared, slightly technical Thai/Latin forms give headings and figures an instrument-panel feel. Anuphan is a calm, readable Thai text face. Weights loaded: Bai Jamjuree 600/700 and 700 italic; Anuphan 400/500/600.

### Hierarchy
- **Display** (700 italic, clamp(2.6rem, 13vw, 3.4rem), 0.95, uppercase): the DECO RZ5 wordmark only. The "5" is red, echoing the poster.
- **Numeral** (700, 2–2.2rem, 1): price, deposit amount and booking code; tabular figures across the page.
- **Headline** (700, 1.6rem, 1.2): the page title, once per page.
- **Title** (700, 1.1rem): card legends next to their step badge, and the button's main label (1.05rem, 1.35).
- **Body** (400, 16px, 1.6): running text. Inputs use 500 at 1rem.
- **Label** (600, 0.95rem): field labels above inputs.
- **Caption** (400, 0.75–0.82rem, 1.5, Steel): helper text, payment details, footers.

### Named Rules
**The Figures-in-Display Rule.** Any number the buyer must act on or keep (price, amount, gifts remaining, code) is set in Bai Jamjuree 700. Body numbers stay in Anuphan.

**The Balanced-Thai Rule.** Multi-line Thai labels, captions and button text use `text-wrap: balance`, and fixed phrases (bank name, company name) are held together with `nowrap` spans so no line ends on a stray word.

## Layout

A single centred column, `max-width: 560px`, with 16px side gutters and safe-area padding at the top and bottom. The brand bar sits above the sheet, and the sheet stacks the status banner, title, three numbered cards, consents, verification and the full-width button, 16px apart. Inside a card the fields sit 18px apart, and a label sits 8px above its control. Colour chips use a three-column grid with 8px gaps, and segmented controls split their width equally. There are no breakpoints. The column simply narrows, and the wordmark and QR plate scale with `clamp()` and `min(248px, 76vw)`.

## Elevation & Depth

The system is flat at rest. Depth comes from tone: recessed wells (obsidian, field) inside raised cards (gunmetal gradient), all edged with 1px hairlines.

### Shadow Vocabulary
- **QR plate lift** (`box-shadow: 0 10px 30px rgb(0 0 0 / 0.55)`): the white QR plate only, so it reads as a physical card to scan.
- **Action lift** (`box-shadow: 0 8px 20px rgb(0 0 0 / 0.5)`): the primary button. It is a neutral black shadow, removed when the button is disabled.
- **Focus glow** (`box-shadow: 0 0 0 3px rgb(215 25 32 / 0.25)`): text inputs on focus, together with a red border.
- **Chip edge** (`inset 0 0 0 1px rgb(255 255 255 / 0.22)`): keeps the Obsidian Black paint sample visible on a dark chip.

### Named Rules
**The Two-Lifts Rule.** Only the QR plate and the primary action cast shadows. Cards, chips and panels never do.

## Shapes

Corners are sharp but softened: 4px on segment buttons inside their track, 6px on inputs, chips, badges and thumbnails, and 10px on cards, panels, banners and the main button. A full pill (999px) is used only for the small "deducted at delivery" payment tag. Borders are 1px hairlines. Upload drop zones use a dashed hairline that becomes solid green once a file is attached. Paint samples are 32px circles.

## Components

### Buttons
- **Shape:** 10px corners, full width.
- **Primary:** Racing Red fill, white text, 14px 16px padding. Two stacked lines: a Bai Jamjuree main label led by an inline 22px check icon, and an Anuphan 500 sub-line at 0.82rem.
- **Hover / Active:** Ignition Red on hover; on press it moves down 1px (0.15s, `cubic-bezier(0.16, 1, 0.3, 1)`).
- **Disabled:** dark oxblood fill (`#4a1d20`) with dusty-rose text (`#c9a0a2`), no shadow, `not-allowed` cursor. `aria-busy` shows a progress cursor.
- **Text link button:** an underlined inline control that inherits its colour, used for "retry" in the status banner.

### Segmented control
- **Style:** a Field track with a hairline border and 3px padding. Each option is its own bordered Gunmetal button (4px corners, 10px 8px padding, 500 weight).
- **Selected:** solid Racing Red fill and border, white text at 600.
- **Hover:** border goes to Hairline Strong. Focus uses the shared 2px Ignition Red outline.

### Colour chips
- **Style:** a three-column grid of Field tiles (6px corners, hairline border) with a flat 32px paint circle on top, the English colour name in Bai Jamjuree 600, and the Thai name as a caption.
- **Selected:** Racing Red border with a 1px inset ring and an Ember Wash fill.

### Select (brand and model)
The native `<select>` dressed as an input: Field background, hairline border, 6px corners, 12px 14px padding, our own chevron on the right (no native arrow). The last brand option is always "ยี่ห้อ/รุ่นอื่น (กรอกเอง)" and opens the typed model and colour inputs. A model's catalogue link sits under it as a Steel caption link.

### Text-only colour chips
Colours the Sheet lists that are not RZ5's official three get the same tile with the Thai name in Bai Jamjuree 600 and no paint circle: no hex is invented. Every model except the RZ5 ends its chips with "สีอื่น (พิมพ์เอง)", which opens the typed colour field.

### Price box
An Obsidian well (Hairline Strong border, 10px corners) under the subsidy question: list price, each deduction with a minus, then the estimated net in Bai Jamjuree 700 at 1.25rem above a hairline. Before the buyer chooses, only the list price shows. Its conditions sit under it in Steel 0.8rem. Hidden when the model has no price.

### Cards / Containers
- **Corner Style:** 10px.
- **Background:** Gunmetal Light fading to Gunmetal over the first 140px.
- **Shadow Strategy:** none (see Elevation).
- **Border:** 1px Hairline.
- **Internal Padding:** 18px 16px 20px, 18px between children.
- **Legend:** a step badge (a 24px outlined square with a Hairline Strong border, 6px corners and a Platinum numeral) followed by the title in Bai Jamjuree 1.1rem.

### Inputs / Fields
- **Style:** Field background, 1px Hairline border, 6px corners, 12px 14px padding, Anuphan 500 at 1rem, Steel Dim placeholder.
- **Hover:** Hairline Strong border.
- **Focus:** Racing Red border plus a 3px red focus glow; the default outline is suppressed.
- **Error:** Signal Pink-Red border; the message appears as Signal Pink-Red text below. It sits at its own field, for choices, uploads and checkboxes too. The form's button stays enabled: pressing it marks every field that needs work and moves to the first one.

### Upload drop zone
A Field row with a 1px dashed Hairline Strong border and 10px corners. It holds a 22px line icon, a bold label with a caption that truncates to one line, and a 44px thumbnail once a file is set. When a file is attached the border turns solid dark green (`#2f5a41`) and the icon turns Pit-Lane Green.

### Payment panel (signature)
An Obsidian well with a Hairline Strong border and 10px corners, all centred. The deposit amount in Numeral style sits next to a red-ink outlined pill tag, with the "n units × 1,000" calculation below it in Steel. Under that is the white QR plate (12px padding, 10px corners, QR lift) and then the caption and bank details. The amount and the QR swap together when the unit count changes.

### Perk chips
The brand header lists the finance and registration perks as a wrapping row of chips: 1px Hairline Strong border, 6px corners, translucent obsidian fill so the hero bike shows through, platinum 0.82rem text that never wraps inside a chip. Every conditional perk keeps its asterisk, and one Steel footnote line under the row carries the condition. No icons, no bullets, no "see all" disclosure: every perk is visible at once.

### Brand header (campaign lockup)
Follows the client's own RZ5 poster. The lockup is DECO, a 1px `rule-strong` hairline, then the P-Bike EV mark, sitting straight on the obsidian ground with no plate behind it. DECO uses the reversed file `public/logo-deco-rev.png` (white with the lime drop kept). P-Bike uses `public/logo-pbike-rev.png`, where only the black and grey ink is turned white and teal, green, orange and blue stay original. The header box carries the RZ5 cut from the poster (`public/rz5-hero.webp`), `object-fit: cover`, darkened, and masked to transparent on the left (under the text), the right, and the bottom. The status link is a translucent obsidian pill. On the booking document a brand with a file in `BRAND_LOGOS` (src/lib/booking.ts) shows its logo beside P-Bike's; any other brand prints its name in Bai Jamjuree 700 at the same place; an unknown brand shows neither. The two staff texts print side by side at 7.5pt under the price table and the page must stay one A4 sheet at the Sheet's caps. On white paper (booking document and PDF) the original full-colour files `logo-pbike.png` and `logo-deco.png` are used, with clear space around them.

### Icons
Lucide-style 24px line icons with a 1.75 stroke and round caps, drawn in `currentColor`, inline SVG only, 18–22px in use.

## Do's and Don'ts

### Do:
- **Do** keep every surface on the obsidian, field and gunmetal ramp, with 1px hairline borders.
- **Do** set every actionable or keepable number in Bai Jamjuree 700 with tabular figures.
- **Do** use the shared focus treatment: a 2px Ignition Red outline offset 2px, or a red border plus a 3px glow on text inputs.
- **Do** honour `prefers-reduced-motion`: all transitions are removed.
- **Do** keep each promotional figure next to its asterisk and its condition.

### Don't:
- **Don't** fill or border step numbers, badges or static containers in red. Red fills mean live, chosen or the next action, and decorative red never grows beyond a small mark.
- **Don't** add shadows to cards, chips or panels. Only the QR plate and the primary button lift.
- **Don't** introduce a light theme or white surfaces. The only white surface is the QR plate, because a scanner needs it.
- **Don't** use more than one primary (red) button per screen.
