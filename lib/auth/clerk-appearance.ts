/**
 * Shared Clerk component theming so `<SignIn />`, `<SignUp />` and the user
 * profile read from the Unit 17 role tokens instead of Clerk's palette.
 * This themes Clerk's own components; it is not a custom auth screen.
 */
export const clerkAppearance = {
  variables: {
    colorPrimary: "#1d5fcc",
    colorBackground: "var(--panel)",
    colorInput: "var(--input)",
    colorForeground: "var(--ink)",
    colorMutedForeground: "var(--muted)",
    colorNeutral: "var(--ink)",
    colorDanger: "var(--red-text)",
    borderRadius: "6px",
    fontFamily: "var(--font-body)",
    fontSize: "15px",
  },
  elements: {
    // Clerk derives button shades from colorPrimary, which it cannot do from
    // a CSS variable, so the primary button is set explicitly to match
    // .btn--primary in both themes.
    formButtonPrimary: {
      backgroundColor: "var(--primary)",
      backgroundImage: "none",
      color: "var(--on-primary)",
      boxShadow: "none",
      fontWeight: 600,
      height: "44px",
      "&:hover, &:focus": {
        backgroundColor: "var(--primary-hover)",
        color: "var(--on-primary)",
      },
    },
    card: {
      boxShadow: "none",
      border: "1px solid var(--rule)",
    },
    headerTitle: {
      fontFamily: "var(--font-display)",
      fontStretch: "112%",
      fontWeight: 700,
      letterSpacing: "-0.02em",
    },
    footerActionLink: {
      color: "var(--link)",
    },
  },
} as const;
