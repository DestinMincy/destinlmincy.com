/**
 * Shared Clerk component theming so `<SignIn />` and `<SignUp />` read from
 * the site's semantic theme tokens instead of Clerk's default palette.
 * This themes Clerk's own components; it is not a custom auth screen.
 */
export const clerkAppearance = {
  variables: {
    colorPrimary: "var(--accent)",
    colorBackground: "var(--surface-panel)",
    colorInput: "var(--surface)",
    colorForeground: "var(--text)",
    colorMutedForeground: "var(--text-muted)",
    colorDanger: "var(--danger)",
    borderRadius: "0px",
    fontFamily: "var(--font-body)",
  },
  elements: {
    // Clerk derives button shades from colorPrimary, which it cannot do from
    // a CSS variable: the primary button rendered transparent with black
    // text (invisible in dark mode). Mirror the site's .button--primary.
    formButtonPrimary: {
      backgroundColor: "var(--signal)",
      backgroundImage: "none",
      color: "var(--signal-text)",
      boxShadow: "none",
      fontWeight: 750,
      clipPath:
        "polygon(0 0, calc(100% - 9px) 0, 100% 9px, 100% 100%, 9px 100%, 0 calc(100% - 9px))",
      "&:hover, &:focus": {
        backgroundColor: "var(--signal)",
        color: "var(--signal-text)",
        opacity: 0.92,
      },
    },
  },
} as const;
