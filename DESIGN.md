---
name: Sixcut
description: One video in, six posts out, signed like the way to a gate.
world: "wayfinding-cartography-signage-terminal-yellow-wayfinding"
colors:
  sign-yellow: "#f5b514"
  band-ink: "#111214"
  ground: "#ffffff"
  panel: "#f4f3ef"
  deep: "#e7e5df"
  ink: "#111214"
  text-secondary: "#45464b"
  muted: "#696a6f"
  hairline: "rgba(17, 18, 20, 0.16)"
  confirmed-green: "#1a7a43"
  failure-red: "#c0311c"
  ground-dark: "#131416"
  panel-dark: "#1c1d20"
  deep-dark: "#26272b"
  ink-dark: "#f4f3ef"
  text-secondary-dark: "#c3c4c8"
  muted-dark: "#9c9da2"
  rule-dark: "#74757b"
  hairline-dark: "rgba(244, 243, 239, 0.16)"
  confirmed-green-dark: "#54c486"
  failure-red-dark: "#ff8068"
typography:
  display:
    fontFamily: "Source Sans 3, system-ui, Segoe UI, sans-serif"
    fontSize: "64px"
    fontWeight: 900
    lineHeight: "62px"
    letterSpacing: "-0.03em"
  headline:
    fontFamily: "Source Sans 3, system-ui, Segoe UI, sans-serif"
    fontSize: "40px"
    fontWeight: 900
    lineHeight: "44px"
    letterSpacing: "-0.02em"
  section:
    fontFamily: "Source Sans 3, system-ui, Segoe UI, sans-serif"
    fontSize: "30px"
    fontWeight: 900
    lineHeight: "34px"
    letterSpacing: "-0.012em"
  title:
    fontFamily: "Source Sans 3, system-ui, Segoe UI, sans-serif"
    fontSize: "24px"
    fontWeight: 900
    lineHeight: "28px"
    letterSpacing: "-0.012em"
  subtitle:
    fontFamily: "Source Sans 3, system-ui, Segoe UI, sans-serif"
    fontSize: "18px"
    fontWeight: 700
    lineHeight: "24px"
  nav:
    fontFamily: "Source Sans 3, system-ui, Segoe UI, sans-serif"
    fontSize: "18px"
    fontWeight: 600
    lineHeight: 1
  lede:
    fontFamily: "Source Sans 3, system-ui, Segoe UI, sans-serif"
    fontSize: "18px"
    fontWeight: 400
    lineHeight: "26px"
  body:
    fontFamily: "Source Sans 3, system-ui, Segoe UI, sans-serif"
    fontSize: "16px"
    fontWeight: 400
    lineHeight: "24px"
    fontFeature: "tnum"
  label:
    fontFamily: "Source Sans 3, system-ui, Segoe UI, sans-serif"
    fontSize: "15px"
    fontWeight: 600
    lineHeight: "20px"
  small:
    fontFamily: "Source Sans 3, system-ui, Segoe UI, sans-serif"
    fontSize: "14px"
    fontWeight: 400
    lineHeight: "20px"
  code:
    fontFamily: "ui-monospace, Cascadia Mono, Consolas, monospace"
    fontSize: "13px"
    fontWeight: 400
    lineHeight: "20px"
rounded:
  xs: "2px"
  sm: "4px"
  md: "6px"
spacing:
  xs: "4px"
  sm: "8px"
  md: "12px"
  lg: "16px"
  xl: "20px"
  2xl: "24px"
  3xl: "32px"
components:
  band-top:
    backgroundColor: "{colors.sign-yellow}"
    textColor: "{colors.band-ink}"
    height: "64px"
    padding: "0 32px"
  band-action:
    backgroundColor: "{colors.sign-yellow}"
    textColor: "{colors.band-ink}"
    height: "96px"
    padding: "16px 32px"
  tab:
    textColor: "{colors.band-ink}"
    typography: "{typography.nav}"
    rounded: "{rounded.md}"
    height: "40px"
    padding: "0 14px"
  tab-current:
    backgroundColor: "{colors.band-ink}"
    textColor: "{colors.sign-yellow}"
  sign-square:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.ground}"
    rounded: "{rounded.md}"
    size: "44px"
  sign-square-lg:
    size: "56px"
  sign-square-sm:
    size: "32px"
  sign-square-xs:
    rounded: "{rounded.sm}"
    size: "20px"
  button:
    backgroundColor: "{colors.ground}"
    textColor: "{colors.ink}"
    rounded: "{rounded.md}"
    height: "40px"
    padding: "0 14px"
  button-hover:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.ground}"
  button-primary:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.ground}"
    rounded: "{rounded.md}"
    height: "40px"
    padding: "0 14px"
  button-primary-hover:
    backgroundColor: "{colors.ground}"
    textColor: "{colors.ink}"
  button-go:
    backgroundColor: "{colors.band-ink}"
    textColor: "{colors.ground}"
    typography: "{typography.title}"
    height: "60px"
    padding: "0 8px 0 24px"
  input:
    backgroundColor: "{colors.ground}"
    textColor: "{colors.ink}"
    typography: "{typography.body}"
    rounded: "{rounded.md}"
    height: "44px"
    padding: "0 12px"
  tile:
    backgroundColor: "{colors.ground}"
    textColor: "{colors.ink}"
    rounded: "{rounded.md}"
    height: "60px"
    padding: "8px 12px"
  tile-off:
    textColor: "{colors.muted}"
  segmented:
    textColor: "{colors.ink}"
    rounded: "{rounded.md}"
    height: "44px"
    padding: "0 20px"
  segmented-pressed:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.ground}"
---

# Design System: Sixcut

## Overview
**Creative North Star: "The Sign to the Gate"**

Sixcut is drawn as international airport wayfinding (catalog world `wayfinding-cartography-signage-terminal-yellow-wayfinding`, seed reference `seed:bc8bdd46ae184c87`). The person chose it from a three-card hand, and it replaced an earlier amber-and-off-white card look. A sign in a terminal does two things: it says where you are, and it says where to go next. The app does the same with two yellow bands. The top band is on every screen and names the five parts of the app. The lower band appears on screens that have a next step, and holds that step as one black button with a boxed arrow.

Everything between the bands is black type and 2px black rules on white, with one warm grey panel for the second column. Each platform is a destination: a black square with a white pictogram, its name in heavy type, an arrow, and the tiles for the formats that go there. The same row is used to choose places, to watch them go live, and to connect an account. Nothing floats, nothing glows, and no platform's own colour appears.

The system rejects the white-card scheduler on a grey page and the neon dark "pro video" tool. Dark mode is the same sign at night: the bands stay yellow with black type, and only the ground, panel, type and rules change.

**Key Characteristics:**
- Two sign-yellow bands: where you are (top), what happens next (bottom).
- Destination rows: pictogram square, name, arrow, tiles.
- 2px rules divide the screen; sections are a rule and a heading.
- One typeface, Source Sans 3, with weight 900 for anything a sign would say.
- Flat: no drop shadows, no gradients, 6px corners.
- Green and red carry state only; yellow carries place and choice only.

## Colors
A two-colour sign, yellow and black, on white, with green and red reserved for what a platform reported.

### Primary
- **Sign Yellow** (`sign-yellow`): the two bands, and marks that say "this one": the tick in a chosen tile, the current tab's type, the next step's square, today's date, a clip's number, the clip range on the timeline and transcript, the progress fill along the bottom of a tile, and the arrow box of the one action. The same value in light and dark.
- **Band Ink** (`band-ink`): all type, rules, controls and squares that sit on yellow. The same value in light and dark.

### Neutral
- **Ground** (`ground`, dark `ground-dark`): the page and the first column.
- **Panel** (`panel`, dark `panel-dark`): the second column, side panels, the first-steps strip, table and calendar heads, row hover.
- **Deep** (`deep`, dark `deep-dark`): empty image wells and progress tracks.
- **Ink** (`ink`, dark `ink-dark`): type, sign squares, primary buttons, 2px rules and field borders. In dark the rules use `rule-dark`, a mid grey, so they do not glare.
- **Text Secondary** (`text-secondary`, dark `text-secondary-dark`): ledes and the second line of a tile.
- **Muted** (`muted`, dark `muted-dark`): hints, table heads, unchosen and dashed states.
- **Hairline** (`hairline`, dark `hairline-dark`): 1px lines between rows inside a section.

### Tertiary
- **Confirmed Green** (`confirmed-green`, dark `confirmed-green-dark`): a platform has confirmed something: a post is live, an account is connected, a first step is done, a permission is granted.
- **Failure Red** (`failure-red`, dark `failure-red-dark`): something did not go out, an error, and the "never" column of permissions.

### Named Rules
**The Two Bands Rule.** Yellow as a surface exists only as the top band and the lower action band. No card, panel, button or alert is filled yellow.

**The Chosen Mark Rule.** Away from the bands, yellow is a small mark that means "this one" or "this far". If it does not answer which or how far, it is not yellow.

**The Reported State Rule.** Green and red are never decoration and never brand. Each one always sits next to words that say what happened.

**The One Square Rule.** Platforms are told apart by pictogram and name on the same black square, never by the platform's own colour.

## Typography
**Display and Body Font:** Source Sans 3 (variable, weights 200 to 900, self-hosted in `public/fonts/` with its OFL licence; fallback system-ui, Segoe UI, sans-serif). One family does everything, as on a sign: rank comes from weight and reversal before size.

**Mono Font:** ui-monospace, Cascadia Mono, Consolas. Only for paths, keys and hosts the person may copy.

Sentence case everywhere. Tabular figures on the whole page. Headings use balanced wrapping. Paragraphs are held to 72ch.

### Hierarchy
- **Display** (900, 64px/62px, -0.03em; 44px/44px under 900px): the welcome screen's one sentence. Nowhere else.
- **Headline** (900, 40px/44px, -0.02em; 32px/36px under 900px): the name of the screen.
- **Section** (900, 30px/34px, -0.012em): the heading of the second column and the live count.
- **Title** (900, 24px/28px, -0.012em): section headings, destination names, the one action's label.
- **Subtitle** (700, 18px/24px): tile names, step titles, small headings.
- **Nav** (600, 18px, single line): tabs on the top band.
- **Lede** (400, 18px/26px, secondary colour): one sentence under a screen name.
- **Body** (400, 16px/24px): text and fields. Buttons use the same size at 600.
- **Label** (600, 15px/20px): field labels, status words, the small line on the action band.
- **Small** (400, 14px/20px, muted or secondary): hints, footer, table heads (600), the second line of a tile (14px/18px).
- **Code** (13px/20px mono, on panel with a hairline border).

### Named Rules
**The Sign Weight Rule.** Anything that names a place or a step is weight 900. Anything a person reads or types is 400. Labels and controls sit at 600 to 700. There is no light or italic text.

## Layout
The shell is a column: the top band (64px, sticky), the view, the action band (sticky at the bottom, at least 96px, absent when empty), and a footer over a 2px rule. Bands and columns use 32px side padding, 16px under 900px.

The Post, tracking, welcome and empty screens split the view into two equal columns divided by a 2px rule: the thing on the left on ground, where it goes on the right on panel. Other screens use a single page column up to 1264px wide with 32px padding. The single-video screen uses a main column and a 380px panel aside.

Spacing in use is 4, 8, 12, 16, 20, 24 and 32px. Controls are 8px apart, fields 16px, sections 24 to 32px. These are written as literals in the stylesheet, not as variables.

Breakpoints: at 1180px the destination row drops its arrow and puts the tiles on their own line, and the video aside moves under the main column. At 900px the columns stack, the top band wraps with the tabs on a scrolling second line, the action band stops being sticky and the one action stretches to full width.

## Elevation & Depth
Flat. There are no drop shadows anywhere. Depth is said with a 2px rule, the panel tone, or reversal (black on white becomes white on black).

**Shadow Vocabulary**
- `inset 0 0 0 2px` in the rule colour: a 2px outline drawn inside a square or the disabled action, so its size does not change. It is a rule, not a shadow.
- `0 2px 0` in the text colour: the underline under the word being spoken in the transcript.

Dialogs sit over a 60% ink scrim with a 2px ink border and no shadow. Toasts are solid ink.

**The Rule Not Shadow Rule.** If two areas need separating, draw a 2px rule or change to the panel tone. Never lift one with a shadow.

## Shapes
Corners are 6px on everything a person can press or type in, and on sign squares. Marks smaller than 32px (tick boxes, the smallest square, badges, thumbnails, calendar posts, inline code) use 4px, and the 10px status dot uses 2px.

Borders are 2px in the rule colour for structure and controls, 1px hairlines between rows inside a section. A dashed 2px border in muted means "not chosen", "not available" or "drop here". Sections are opened by a 2px top rule and a heading; they have no side or bottom border and no fill.

Icons are 24-unit stroke drawings with round caps and joins: 2px stroke at 20px in controls, 2.2px in squares, 2.6px for the 32px destination arrow.

## Components

### Sign band
The top band holds the mark (a band-ink square with a yellow diagonal cut, the app icon reversed; the app icon itself is a sign-yellow tile with a band-ink cut), the name at 900 26px, five tabs, the "Runs on this computer" link with a lock square, and two 40px outlined tools. A tab is 40px high with 14px side padding; hover darkens it by 10% ink; the current tab reverses to band-ink with yellow type. Count badges are 22px band-ink squares with yellow figures and reverse on the current tab.

The action band holds, left to right: an optional segmented choice, a 900 30px/32px statement with one 600 15px line under it, then at the far right any secondary control and the one action. Buttons, fields and segments on a band take band-ink borders; fields stay white with black type in both themes. Focus rings on a band are band-ink.

### Sign square
A 44px ink square, 6px corners, with a white 26px stroke pictogram or a 900 numeral. Sizes: 56px for destination rows, 32px in tables and steps, 20px (4px corners) in calendar posts. States used on steps: outlined in muted (not yet), yellow with a band-ink inner rule (next), green (done). On a band the square is always band-ink with white.

### Destination row
A grid of 56px square, name, 32px arrow, tiles (56px, 0.8fr, 32px, 2fr; 16px gap; 16px vertical padding) between 2px rules. The name is 900 24px/28px with a 14px status or link under it. Tiles sit two across with a 10px gap.

A tile is at least 60px high with 8px 12px padding, a 2px rule border, a 700 18px name, a 14px second line and a 28px tick box at the right. Chosen: the tick box fills sign yellow with a band-ink tick inside a text-colour border. Not chosen or unavailable: dashed muted border, no fill, muted name. Live: green border and a green tick box; when it first turns live the tick lands with a 420ms scale-in. Scheduled: a clock in an outlined box. Failed: red border, red second line. While uploading, a 5px yellow bar fills along the bottom edge. A live tile with a link is the link, and takes the panel tone on hover. Keyboard focus shows a 3px outline around the whole tile.

### Buttons
- **Default:** 40px high, 14px side padding, 2px rule border, ground fill, 600 16px. Hover reverses to ink. Active moves down 1px. Disabled is dashed and muted.
- **Primary:** ink fill, reverses to ground on hover.
- **Quiet:** no border, underlined text; underline thickens on hover. Icon-only quiet buttons take the deep tone on hover.
- **Sizes:** small 32px/14px, big 52px/18px, icon-only 40px square.
- **The one action:** 60px high, band-ink fill, white 900 24px label, and at its right a 44px box with a 2.5px yellow border holding a yellow arrow. On hover the box fills yellow and the arrow turns black. Disabled it becomes an outline at 45% ink. One per screen, always on the action band.

### Fields
44px high, 12px side padding, 2px rule border, 6px corners, ground fill. The title field is 52px with 700 24px type. Labels are 600 15px above the field with 4px between. Focus is a 3px outline in the text colour, offset 2px, on every focusable element. Checkboxes and ranges use ink as their accent. The segmented control is a 2px outlined pair of 44px buttons at 700 18px; the pressed one is filled ink.

### Status
A 10px square with 2px corners, then words at 600 15px. Grey for neutral, green for confirmed, red for failed, an outlined square for in progress. The words always say the state; the square never stands alone. Progress bars are 6px tracks in deep with an ink fill.

### Sections, tables and lists
A section is a 2px top rule, 20px, a Title heading, content, 28px. Table heads are 600 14px muted over a 2px rule; rows are divided by hairlines with 12px cell padding; clickable rows take the panel tone on hover. Notes are a 2px outlined box with 12px 16px padding, red border and red 600 text for errors.

### Calendar
A 2px outlined 7-column grid with a panel head row and hairlines between cells (92px minimum height). Today's number sits in a 28px yellow square with a band-ink inner rule. A post is a 28px outlined button with a 20px platform square, the time and the format; green border when live, red when failed.

### Dialogs and toasts
Dialogs are 600px wide (480px small), ground fill, 2px ink border, header and footer divided by 2px rules, and rise 8px over 180ms. Toasts are ink blocks with 600 text, red fill for errors, centred above the action band.

### Motion
Hover and press changes take 150ms with `cubic-bezier(0.16, 1, 0.3, 1)`. Progress fills move linearly (400 to 500ms). Three one-off moves exist: the tick stamping onto a tile that just went live (420ms), the welcome route's arrow travelling in (700ms), and dialogs and toasts rising (180ms). All are cut to nothing under reduced motion.

## Do's and Don'ts

### Do:
- **Do** keep the top band on every screen and put a screen's next step on the lower band, as one statement and one black action with its boxed arrow.
- **Do** show any platform as the destination row: square, name, arrow, tiles.
- **Do** divide with 2px rules in the rule colour and 1px hairlines inside a section.
- **Do** set anything that names a place or step in weight 900, sentence case.
- **Do** pair every green or red mark with words that say what the platform reported.
- **Do** use a dashed 2px muted border for "not chosen", "not available" and "drop here".
- **Do** keep band type, rules and controls in band-ink (#111214) in both themes.
- **Do** keep 6px corners on controls and squares, 4px on marks under 32px.

### Don't:
- **Don't** fill anything but the two bands with yellow as a surface.
- **Don't** use a platform's own colour; the pictogram and the name tell them apart.
- **Don't** add drop shadows, gradients, glows or cards floating on a grey page. The one exception is the phone preview, which imitates a platform's own screen.
- **Don't** put a second filled action beside the one action on the band; secondary controls there are outlined.
- **Don't** use uppercase, letter-spaced labels or small headings above headings.
- **Don't** use green for anything a platform has not confirmed, or red for anything that is not a failure or a refusal.
- **Don't** load a font, script or image from the network; Source Sans 3 is bundled.
