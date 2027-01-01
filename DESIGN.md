# Bloom design language

A brewing instrument, not a form. Read like a dial, feel like hardware, talk like a friend who knows coffee.

Influences and what each one contributes:
- **Nothing OS:** monochrome base, one signal red, round dot-matrix numerals, mono uppercase labels, dot-grid motifs, hardware-like widgets.
- **Oura:** one score up front, then "contributors" that explain it, each with a one-line takeaway. Calm data storytelling, rings.
- **Carrot Weather:** a big hero condition with a line of personality; modular detail below.
- **Not Boring apps / Poolsuite:** chunky, tactile controls that press in; sun-faded retro colour used for flavour and categories, never for chrome.
- **iA Writer:** open straight into the job. No welcome wall, no dashboards before the first action. Type does the work; decoration earns its place.

## 1. Principles

1. **One hero per screen.** Each screen has a single dominant number or object (dose, clock, score, bag). Everything else is quieter.
2. **Space is structure.** No boxed cards by default. Sections are separated by 40 px of space and a mono section label, not borders. Use a surface panel only for interactive clusters or grouped data.
3. **Numbers are the interface.** Hero numbers in Doto. Units small, raised, in mono.
4. **Tactile, not skeuomorphic.** Controls have an ink edge and a hard offset shadow that collapses when pressed. No gradients, no blur shadows on controls.
5. **Colour means flavour.** Chrome is ink, paper and red. Retro colours appear only for flavour families, bag identities and chart categories.
6. **Explain in one line.** Every chart has a plain-English takeaway sentence above it. Charts are secondary to the sentence.

## 2. Tokens

```css
:root {
  /* light: bone paper */
  --bg: #F1EEE7; --panel: #E8E4DB; --raised: #FBFAF6; --ink: #121212; --ink-2: #4A4741; --ink-3: #8A857C;
  --rule: #D9D4C9; --dot: #CFC9BD;
  --red: #E0301E; --red-ink: #FFFFFF; --red-soft: #F6D9D3;
  --good: #1F8A5B; --warn: #C98A00;
  --edge: var(--ink);            /* control outline */
  --press: 3px;                  /* hard shadow depth */
}
/* dark: Nothing black */
--bg: #0A0A0A; --panel: #161616; --raised: #1E1E1E; --ink: #EDEAE3; --ink-2: #B4B0A8; --ink-3: #77736C;
--rule: #262626; --dot: #2C2C2C; --red: #FF4A33; --red-ink: #0A0A0A; --red-soft: #2A1210; --good: #4CC38A; --warn: #F2B53A;
--edge: #EDEAE3;
```

Retro palette (flavour families, bag identities, chart categories). Same values in light and dark; text on them is always `#121212`.

| Family | Colour |
|---|---|
| Fruity | `#FF6F59` coral |
| Floral | `#F7A8C8` pink |
| Sweet | `#FFC15E` marigold |
| Nutty & cocoa | `#C89268` cocoa |
| Spice | `#F28C3A` orange |
| Sour & fermented | `#D4DE5A` lime |
| Green & vegetal | `#6CC18E` mint |
| Roasted | `#A08C7A` taupe |
| Other | `#B9BDC2` grey |
| (extra for bags) | `#7EC8E3` pool blue, `#B9A6F2` lilac |

Bag identity colour: deterministic hash of the bag id into the 11-colour list, overridable later.

## 3. Type

Self-hosted in `fonts/` (OFL): Doto (variable, wght + ROND), Space Grotesk (variable 300 to 700), Space Mono 400/700.

| Role | Font | Size / line | Notes |
|---|---|---|---|
| Hero numeral | Doto 700, ROND 100 | 96 to 128 px / 0.9 | dose, clock, score. `letter-spacing:-.02em` |
| Big numeral | Doto 800, ROND 100 | 44 to 56 px / 1 | stat tiles, rank numbers |
| Never | Doto | under 32 px | unreadable; use Space Grotesk 700 tabular |
| Title | Space Grotesk 700 | 28 / 1.1, -0.03em | screen and bag names |
| Heading | Space Grotesk 700 | 20 / 1.2, -0.02em | |
| Body | Space Grotesk 400 | 16 / 1.5 | |
| Small | Space Grotesk 500 | 14 / 1.4 | |
| Label | Space Mono 400 | 11 / 1.3, uppercase, 0.12em | section labels, units, axis labels, metadata |
| Data | Space Mono 700 | 13 to 15 | inline figures in rows |

Section labels are mono, `--ink-3`. Numbering only on the Insights drill-in rows.

## 4. Components

- **Button primary:** ink fill, `--bg` text, 2 px `--edge` border, radius 999, height 56, Space Grotesk 700 17 px, `box-shadow: 0 var(--press) 0 var(--red)`. `:active` → `transform: translateY(var(--press)); box-shadow: 0 0 0 var(--red)`. 90 ms.
- **Button secondary:** transparent, 2 px edge, shadow `0 var(--press) 0 var(--edge)`, same press.
- **Text button:** underline 1.5 px offset 4 px.
- **Chip:** height 36, radius 999, 1.5 px edge, `2px 2px 0 var(--edge)` shadow, press collapses. Selected: filled (flavour colour or ink). Unselected flavour chip: flavour colour as a 10 px dot on the left only.
- **Selector (segmented):** track `--panel`, radius 16, padding 4; segments with icon above label; selected segment is `--raised` with 1.5 px edge and 2 px hard shadow, looks like a pressed-up key.
- **Switch:** 52x32, track outlined in edge, knob a filled ink circle; on = red track. Physical.
- **Detent scale (replaces sliders for 1-5 and ratio):** a row of segments (Nothing battery style). Tap or drag across; filled segments ink, current segment red. Keyboard: arrows. `role="slider"` with aria-valuenow.
- **Dial (volume):** see Brew. SVG, 240 px, tick ring of 60 dots, filled dots up to value, red indicator dot, Doto value centred. Drag in a circle or vertically; 10 ml detents with `navigator.vibrate(4)` per detent. Arrow keys ±10, PageUp/Down ±50. Range 100 to 1000 ml.
- **Ring (Oura):** 10 px stroke, `--rule` track, value arc in ink (or red for the primary), round caps, Doto value centred, mono label below.
- **Dot meter:** N dots in a row, filled to a value; optional coloured window (e.g. peak rest days). Used for freshness, rating (5 dots), counts.
- **Panel:** `--panel` fill, radius 24, no border, no shadow, padding 20. Only for grouped controls and data clusters.
- **Rows:** 56 min height, hairline `--rule` divider between, no box.
- **Sheet:** full-height on phones (top radius 28), grab handle, title in Space Grotesk 700 22, sticky footer with primary button.
- **Dot-grid background** (motif, use sparingly: Brew hero, timer, empty states): `radial-gradient(var(--dot) 1px, transparent 1.2px) 0 0/12px 12px`.
- **Icons:** 1.75 px stroke line icons, 24 px, squared ends. Method icons: cone dripper, plunger press, AeroPress tube.

Motion: 120 to 200 ms, `cubic-bezier(.2,.8,.2,1)`; presses 90 ms; numbers can tick (count up) on change, 250 ms. All off under `prefers-reduced-motion`.
Haptics: `navigator.vibrate` 6 ms on primary presses, 4 ms per dial detent, 30 ms on timer step change. Guard for support.

## 5. Copy voice

Warm, knowledgeable, a little dry wit (Carrot-light, never snide). One contextual line on Brew, e.g.:
- "Twelve days off roast. Right in the window."
- "Four days off roast. Expect a lively bloom; give it 45 seconds."
- "Day 52. Still coffee. Go a touch hotter to coax it."
- No bag: "No bag picked. Here's a solid house recipe."
Canadian spelling. No em dashes anywhere.

## 6. Layout

16 px gutters at phone width, 24 px at 600 px and up. Max column 560. Section gap 40. Top bar 52 px: mono wordmark `BLOOM` left (Space Mono 700, 0.2em), icon buttons right. Tab bar: 64 px, `--bg` with a top hairline, icons only plus a red 4 px dot under the active tab, labels in mono 10 px.

## 7. Amendment: duotone pass (overrides sections 2 and 4 where they conflict)

Reference: Poolsuite FM. The whole app is **two tones**, ink and cream, plus a single signal red used rarely. Images are crushed to 1-bit dither. Buttons are squared.

**Palette**
- Light: `--bg: #EEE6D2` (cream), `--ink: #1C1A15`, `--ink-2: #4A453A`, `--ink-3: #7D7666`, `--panel: #E3DAC3`, `--raised: #F6F0E1`, `--rule: #CFC5AC`, `--dot: #C9BEA3`.
- Dark: invert the pair: `--bg: #15130F`, `--ink: #EEE6D2`, `--ink-2: #BDB4A0`, `--ink-3: #7F7867`, `--panel: #201D17`, `--raised: #2A261E`, `--rule: #322D24`, `--dot: #3A342A`.
- Accessibility (v17): tertiary text `--ink-3` is `#605A4C` (dark `#989077`) so it reaches 4.5:1 on bg, panel and raised. Red **text** uses `--red-text: #B02214` (dark `#FF6450`); `--red` stays for fills, dots and large numerals.
- `--red: #E0301E` (dark: `#FF4A33`) only for: live state (timer progress, current value markers), the cup dot on the extraction map, "missed" notes, destructive actions. Nothing else is coloured.
- The retro colour palette in section 2 is retired. **Flavour families and bag identities are encoded by 1-bit patterns**, not colours: e.g. Fruity = fine dots, Floral = small diamonds, Sweet = 50% checker, Nutty & cocoa = diagonal lines, Spice = crosshatch, Sour & fermented = horizontal stripes, Green & vegetal = vertical stripes, Roasted = dense 75% dots, Other = sparse dots; bags hash into the same 9 plus brick and zigzag. Patterns are tiny SVG `<pattern>`s or CSS gradients drawn in `--ink` on `--bg`, so they invert with the theme. Always paired with a text label (never pattern alone).

**Inverse blocks:** headers, hero panels and the top bar can be ink-filled with cream text (Poolsuite title bars). Use for: top bar, timer, extraction map frame, the favourite-coffee tile, section header bars on Insights. Double rules (two 1 px lines 2 px apart) as dividers under inverse bars.

**Dithered images:** every bag photo is displayed as a 1-bit Atkinson dither that follows the theme.
- On save (and lazily for existing photos), generate a dither mask: downscale to display width / 2, convert to luminance, auto-levels (2nd to 98th percentile stretch), Atkinson error diffusion, write a PNG where ink pixels are opaque black and paper pixels are transparent. Store it in the photo record (`dither` blob, plus `ditherFull` up to 600 px wide for the detail hero, generated on first view and cached).
- Render as an element with `background: var(--ink)` and `mask-image: url(<objectURL>)`, `mask-size: cover`, on a `var(--bg)` base, with `image-rendering: pixelated` so pixels stay crisp at 2x. Theme switch recolours for free.
- Bag detail gallery has a small squared toggle "ORIGINAL" to show the real colour photo on demand. Thumbs never show colour.
- Revoke object URLs exactly as before.

**Texture:** a tiling 1-bit stipple (blue-noise-like) 128 px PNG mask, used sparingly: the outer edge of the top bar, empty states and the timer background, fading in from edges (mask with a linear gradient). Not behind body text.

**Shape:** all buttons, chips, segments, inputs, tiles and sheets use **squared corners: radius 4 px** (sheets 8 px at the top). No pill shapes anywhere. Keep the 1.5 to 2 px ink edge and hard offset shadow with press-in. Segmented controls look like the Poolsuite transport bar: one outlined box divided by vertical rules, the active segment inverted (ink fill, cream text). Rings, dots and dials stay round (they are instruments, not buttons).

**Correction to dithered images (no negatives in dark mode):** a 1-bit mask drawn in `--ink` turns photos into negatives in dark mode. Photos therefore always render in fixed print tones, whatever the theme: container background `#EEE6D2`, masked layer `#1C1A15`. In dark mode a photo reads as a cream print set into the dark page, like Poolsuite's cream panels. Illustrations with transparent paper ship as a light/dark pair instead (see the mug).

## 8. Illustration: the mug

`icons/mug-dither.png` (light theme: opaque pixels are ink) and `icons/mug-dither-dark.png` (dark theme: opaque pixels are the lit parts) are a 160 x 120 Atkinson-dithered cup on a saucer with steam. Render as a masked element filled with `--ink`, choosing the file by theme, `image-rendering: pixelated`, at 2x (320 x 240) or 1.5x; never smooth-scaled.

Use it for the quiet moments only:
- Shelf with no bags: "Your shelf is empty. Add the bag you're drinking now." + Add a bag.
- Journal with no cups: "No cups logged yet. Your first brew starts on the Brew tab."
- Insights before 3 cups: the mug with a dot meter of progress toward unlocking ("2 more cups to see your patterns").
- Brew with no bag selected: a small version (1x) beside "No bag picked. Here's a solid house recipe."
- The bag picker sheet when there are no active bags.

## 9. Focus rules (v19, override earlier sections where they conflict)

- **One job, one hero.** Each screen answers one question. Brew: how much and when (the dose). Quick sheet: how was it (score, then time). Insights: what to get next, read standing in a shop. Shelf: which bag. Bag page: what is this coffee and how do I brew it best.
- **One line of context.** Brew has exactly one contextual line under the method chip, in one slot so the dose does not move. Priority: dial-in or adjusted, starting point, your taste, home-grinder setting, bloom note, grind. Tapping it opens the sheet that holds the rest.
- **Depth is one tap away.** Anything not needed for the daily loop sits in a closed row or group with a plain label and a few words of what is inside. A group a person fills in opens itself when it holds an answer and stays as they left it.
- **Methodology** goes behind a small `How this works` link. Cup counts, early read and confidence stay visible.
- **Edges and shadows.** Primary button: red hard shadow. Other buttons, keys and segmented controls that act: ink hard shadow. Choices and inline controls (chips, method and ratio chips, context line, rows): an edge or a rule, no shadow. Data surfaces (panels, rows, charts): flat.
- **One control per job.** No duplicate buttons for the same action on a screen; one style switch governs all of Insights.
- **Add by removing.** A new element on a main screen takes the place of another or goes in a fold.

### Insights charts
- Order: summary sentence (with a small score ring and next change), In the shop, Your roasters, Try something new (all open); then Fine-tuning: one segmented style switch and numbered drill-in rows (taste map, flavour compass and the rest). Chart text renders at 11 px or more.
- Every chart has one plain takeaway line and its cup count, and reads as a sentence when there is too little data. No radar charts, no vanity counts.
- Hand-rolled SVG, no libraries (`js/viz.js`). Flavour families are patterns with a text label. The taste map uses Bloom's own flavour taxonomy from `kb.js`; do not copy the SCA/WCR wheel (CC BY-NC-ND).
- Red marks only the current cup.
