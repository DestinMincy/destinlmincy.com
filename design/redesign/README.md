# Redesign boards

Approved mockups for Unit 17 (`context/specs/17-site-redesign.md`).

- `screens/desktop/`, `screens/phone/`: light theme. Phone is 390px wide, rendered at 2x. Tall boards are split into `.partNN.jpg` slices, top to bottom.
- `screens/dark/desktop/`, `screens/dark/phone/`: the same boards in the dark theme.
- `html/`: the exact HTML/CSS each board was rendered from. `PH-` = phone (view at 390px wide); `DK-` = dark. Images resolve to `public/`; fonts load from Google Fonts for viewing only (the app self-hosts them).
- `mockup.css`, `mockup-dark.css`: the shared CSS behind the boards. Reference only; port the values into the app's tokens. The role tables in the spec are authoritative.

The blue dashed boxes on some admin boards are designer notes. They are not UI.
