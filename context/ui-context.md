# UI Context

## Committed Design Direction

The brand should feel **approachable, human, and trustworthy**. Destin runs this agency as a person, not a faceless firm, and the work involves clients' contracts and money, so warmth has to coexist with credibility.

This is an evolution of the existing blue/gold/silver brand, not a rebrand. The palette is a deliberate, long-standing choice and stays. What changes is the execution: the current dark, glowing, sci-fi signals (electric-blue glow, neural canvas atmosphere, Orbitron) read cold and faceless and fight the "approachable & human" goal.

- **Palette:** blue/gold/silver, anchored by the brand colors Blue `#2675e9`, Gold `#ffd700`, and Silver `#c0c0c0`. Blue is primary and structural; blue carries trust. Gold is the warmth carrier and the signal/accent color (emphasis, key actions, highlights), used sparingly. Silver is structural metal (borders, dividers, secondary surfaces, muted text), not a third decorative color. Add warm neutrals (warm off-white surface, warm near-black ink) so nothing reads as cold grey.
- **Type:** Archivo (display) over Atkinson Hyperlegible Next (body and UI). See Typography.
- **Layout primitive:** the hexagon is the signature primitive (see below), supported by a clear grid and hairline rules with generous human spacing. One primitive, repeated, becomes the brand signature. Cards only for genuinely repeated items.
- **Hexagon motif (core, required):** the hex shape is a committed, central design element, not optional decoration. It appears as the brand mark (logo, favicon) and is integrated into page elements: hex-derived/chamfered geometry on key surfaces and image frames (e.g. Destin's headshot in a hex frame), hexagonal section markers and iconography frames, and a restrained hex tessellation as texture where it earns a place. It must NOT return as a glowing animated neural-network node canvas. The discipline: the hexagon is a deliberate, repeated signature, never applied to everything at once. Dense dashboard surfaces stay rectangular for scanning; there the hex appears only as markers, status, or iconography accents, not as panel shapes.
- **Show the human:** real photography of Destin and a first-person voice in copy. This is the single biggest "approachable & human" lever and costs no design tokens.

### Resolved decisions

1. **Light and dark mode, both from the start.** Ship both as first-class, intentional themes; neither is the reflexive default the blocklist warns about. Build on semantic, theme-resolved tokens from day one (see Theming below). Both themes must pass WCAG AA. Dark must be a warm dark, not the old cold blue-black.
2. **Hexagon stays as a core, integrated motif** (see Hexagon motif above), not just a logo. The cold neural-canvas execution is retired; the shape lives on as the signature primitive.

Hard rule: marketing can be expressive; dashboards must be usable. Do not carry heavy glow, clipped cards, or decorative canvas effects into admin/client work surfaces where they damage scanning and repeated use.

## Anti-Trope Rule

`context/frontend-design-taste.md` is the authority on frontend visual design and UI copy. Read it before building any UI. It defines the design-system derivation procedure and the full blocklist of AI "tells" (gradient blobs, purple/blue washes, glassmorphism, bento filler, Inter, banned copy vocabulary and sentence patterns, em dashes, and more). When it conflicts with framework or component-library defaults, it wins.

Short version for this file: avoid the default "AI-generated SaaS" look. Do not use decorative gradient blobs, purple/blue gradient washes, glassmorphism panels, generic bento grids, oversized rounded cards, meaningless glow effects, or stock "AI" visual metaphors unless there is a specific product reason documented in the active unit spec. Gradients are allowed only when they serve a concrete function: depth, state, brand accent, or readable image treatment. They are not a default background strategy. If a page starts to look like a vibe-coded template, stop and simplify toward typography, spacing, hierarchy, real content, and restrained surfaces.

For UI-heavy units, run the design-system derivation in `frontend-design-taste.md` (or an available design-direction/interface-review skill) before implementation, and state the chosen direction back before coding.

### Project reconciliation with the taste blocklist

`frontend-design-taste.md` is written as a general anti-default policy. A few of its "do NOT" items describe defaults this project has replaced with deliberate, documented choices. These are reconciliations, not exceptions to the trope bans:

- The blue/gold/silver palette is a deliberate, long-standing brand choice, not the banned purple-to-blue AI gradient wash. It reads heraldic, not lavender. Use blue and gold as flat brand colors, never as a decorative purple/blue gradient or glow.
- Lucide is the chosen icon set for dashboards, but the taste rule still holds: do not ship untouched default icons identically across every feature; vary and customize.
- The hexagon is a deliberate, committed brand geometry and the signature layout primitive, not the banned AI neural-network atmosphere. Integrate the shape (see Hexagon motif); never revive it as a glowing animated node canvas.
- On the remaining blocklist items: Orbitron is retired (it fights the human direction), and the project ships both light and dark as intentional first-class themes (not the reflexive dark-only the blocklist warns about). Verify WCAG AA contrast in both themes, especially body text and any gold usage.

Everything else in the blocklist (gradient blobs, glassmorphism, glow filler, bento default, colored left/top card stripes, copy vocabulary and sentence patterns, em/en dashes) applies in full.

## Unit 17 Is The Design Authority

As of Unit 17 (`context/specs/17-site-redesign.md`), the approved boards in `design/redesign/` are the visual and copy source of truth for every public page, the client portal and the admin hub. Where this file and Unit 17 disagree, Unit 17 wins. The earlier Zilla Slab and Hanken Grotesk pairing, the clipped-corner buttons, and the gold primary button are retired.

## Colors

Every color is a semantic role token in `app/styles/tokens.css`. Components reference roles only; dark re-points the roles. Never hardcode a hex value in a component.

| Role | Token | Light | Dark |
| --- | --- | --- | --- |
| Page ground | `--ground` | `#FBF8F2` | `#16130F` |
| Sunken (sidebar, rails, alt sections) | `--sunken` | `#F3EEE4` | `#1C1814` |
| Raised neutral (neutral pill, chip) | `--raised` | `#E9E2D5` | `#2A241D` |
| Panel / card | `--panel` | `#FFFFFF` | `#201B16` |
| Input surface | `--input` | `#FFFFFF` | `#16130F` |
| Already-dark sections (footer, carousel) | `--inverse-ground` | `#16130F` | `#0F0D0A` |
| Ink / Ink 2 / Muted | `--ink` `--ink-2` `--muted` | `#17140F` `#3A342C` `#6B6358` | `#F4EEE4` `#D6CCBD` `#A99E8D` |
| Rule / Rule strong / Emphasis rule | `--rule` `--rule-strong` `--rule-emphasis` | `#DDD5C7` `#C0C0C0` `#17140F` | `#3B342B` `#4A4238` `#D6CCBD` |
| Link, quiet button text | `--link` (`--link-hover`) | `#1D5FCC` | `#6FA6FF` (`#9CC2FF`) |
| Primary button | `--primary` + `--on-primary` | `#1D5FCC`, white | same |
| Gold fill ("your move", badges) | `--gold` + `--on-gold` | `#FFD700`, `#16130F` | same |
| Selected chip | `--chip-selected-bg` / `-ink` | `#17140F` / white | `#F4EEE4` / `#16130F` |
| Blue / green / red soft and ink | `--blue-soft` etc. | see tokens.css | see tokens.css |

Brand blue `#2675E9` is for display and brand use only (the logo and brand assets), never body links. No component uses it, so it has no token; add one to `tokens.css` when a component needs it. Gold is a fill, never text on paper. Any surface lighter than mid-grey in dark carries `#16130F` text. Both themes were checked against WCAG AA (every text pair in the table is 5.1:1 or better).

### Theming

Theme setting is System (default), Light or Dark, chosen with the three-option radio group `components/theme/ThemeControl.tsx`. The setting is stored under `dlm-theme` (absent means System), `<html data-theme>` holds the resolved theme, and the inline bootstrap in `lib/theme.ts` applies it before first paint and follows the OS live while the setting is System. The control sits in the marketing footer, the portal account menu, the admin sidebar (icons only, labels kept for screen readers) and the admin phone More sheet.

## Typography

| Role | Font | Use |
| --- | --- | --- |
| Display | Archivo variable (`wdth` axis), weight 700, `font-stretch: 112%`, `letter-spacing: -0.02em` | Headlines, section heads, display numerals (`.disp`; `h1` to `h3` get it by default) |
| Body/UI | Atkinson Hyperlegible Next 400/500/600/700 | Everything else |

Self-hosted from `public/fonts/` (copied from `@fontsource-variable/archivo` and `@fontsource/atkinson-hyperlegible-next`). No external font requests in production. Do not use viewport-scaled font sizes inside dashboard controls.

## Phone Layer

Breakpoint: 767px. Same copy as desktop. Portal and admin use a top bar plus a sticky bottom tab bar (portal: Overview, Projects, Contracts, Payments with count, Subscriptions; admin: Today, Clients, Projects, Payments, More). Tables collapse to one card per row using `td[data-label]`. Relationship tabs wrap to two rows of three. No horizontal scrolling: `document.documentElement.scrollWidth <= 390` on every page (checked by `tests/visual/shoot.ts`).

## Shape And Surfaces

- The hexagon is the signature geometry. Use hex/chamfered `clip-path` shapes deliberately on key marketing surfaces, image frames (Destin's headshot), section markers, and iconography frames. Repeat it enough to read as intentional; do not apply it to every element.
- Marketing may be expressive with the hex geometry; dashboards stay rectangular for scannability, with the hex appearing only as markers, status, or icon accents.
- Dashboard cards/panels should use restrained rectangular surfaces with subtle borders.
- Avoid nested cards.
- Cards are for repeated items, modals, or genuinely framed tools. Page sections should not become floating-card soup.
- Do not use gradients as a substitute for layout, hierarchy, or real content.
- Avoid large rounded rectangles and generic SaaS panels unless the component has a clear operational purpose. Per `frontend-design-taste.md`, do not round every corner uniformly; the hex/chamfer geometry is the deliberate alternative.

## Component Direction

- Use accessible React primitives and local components.
- shadcn/ui is acceptable for dashboard controls if it reduces hand-rolled accessibility work.
- Lucide React is the default icon set if an icon library is added.
- Buttons, tabs, menus, forms, tables, badges, and dialogs must have real states, not decorative placeholders.

## Layout Patterns

- Public pages: full-width sections with constrained inner content, preserving current brand atmosphere.
- Blog: readable article layout, strong metadata, no dashboard chrome.
- Client dashboard: top-level app shell with account/billing context visible and compact navigation.
- Admin dashboard: denser operational layout with tables/lists, filters where needed, and clear empty states.
- Auth pages: use Clerk-hosted or Clerk components unless custom UI is explicitly justified.

## Responsive Requirements

- Public pages must work on mobile, tablet, and desktop.
- Dashboards must remain usable on mobile, but desktop density matters because admin work is likely desktop-first.
- Navigation must not hide critical billing/account/admin controls behind unclear icons.
