/**
 * Shared Clerk component theming so `<SignIn />`, `<SignUp />` and the user
 * profile read from the Unit 17 role tokens instead of Clerk's palette.
 * This themes Clerk's own components; it is not a custom auth screen.
 */
export const clerkAppearance = {
  options: {
    // Full-width "Continue with ..." buttons, as on the M12/M13 boards.
    socialButtonsVariant: "blockButton",
  },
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
      fontSize: "15px",
      textTransform: "none",
      height: "44px",
      "&:hover, &:focus": {
        backgroundColor: "var(--primary-hover)",
        color: "var(--on-primary)",
      },
    },
    buttonArrowIcon: {
      display: "none",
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
    // One full-width button per provider, stacked.
    socialButtons: {
      display: "flex",
      flexDirection: "column",
      gap: "8px",
    },
    // .btn--secondary: panel fill, silver outline, ink text.
    socialButtonsBlockButton: {
      width: "100%",
      height: "44px",
      backgroundColor: "var(--panel)",
      border: "1px solid var(--rule-strong)",
      boxShadow: "none",
      color: "var(--ink)",
      "&:hover": {
        backgroundColor: "var(--panel)",
        borderColor: "var(--muted)",
      },
    },
    socialButtonsBlockButtonText: {
      fontSize: "15px",
      fontWeight: 600,
      color: "var(--ink)",
    },
    dividerLine: {
      backgroundColor: "var(--rule)",
    },
    dividerText: {
      fontSize: "13px",
      color: "var(--muted)",
    },
    formFieldLabel: {
      textAlign: "left",
      fontSize: "14px",
      fontWeight: 600,
      color: "var(--ink)",
    },
    // .input: 44px control, silver outline.
    formFieldInput: {
      height: "44px",
      backgroundColor: "var(--input)",
      border: "1px solid var(--rule-strong)",
      boxShadow: "none",
      fontSize: "15px",
      color: "var(--ink)",
    },
    footerActionText: {
      whiteSpace: "nowrap",
      fontSize: "14px",
      color: "var(--ink-2)",
    },
    footerActionLink: {
      fontSize: "14px",
      fontWeight: 400,
      color: "var(--link)",
      textDecoration: "underline",
      textUnderlineOffset: "0.16em",
      "&:hover": {
        color: "var(--link-hover)",
      },
    },
  },
} as const;

/**
 * The sign-in and sign-up pages (M12, M13) draw their own panel, heading and
 * intro line, so Clerk's card loses its frame and header and sits flush inside
 * that panel. Appearance only: the flow, fields and links are Clerk's.
 */
export const clerkAuthPageAppearance = {
  ...clerkAppearance,
  elements: {
    ...clerkAppearance.elements,
    rootBox: {
      width: "100%",
    },
    // With the padding gone, Clerk's own clipping cut off anything drawn past
    // the edge: the code step's first box lost its border and focus ring.
    // Nothing here needs clipping (no rounded frame), so it is turned off.
    cardBox: {
      width: "100%",
      maxWidth: "100%",
      overflow: "visible",
      boxShadow: "none",
      border: "none",
      borderRadius: 0,
      backgroundColor: "transparent",
    },
    card: {
      width: "100%",
      padding: 0,
      overflow: "visible",
      gap: "18px",
      boxShadow: "none",
      border: "none",
      borderRadius: 0,
      backgroundColor: "transparent",
    },
    // Room for the code boxes' focus ring on every side.
    otpCodeFieldInputs: {
      padding: "3px",
    },
    header: {
      display: "none",
    },
    footer: {
      backgroundColor: "transparent",
      backgroundImage: "none",
      borderTop: "none",
      paddingTop: 0,
      "& > div": {
        borderTop: "none",
        justifyContent: "center",
      },
    },
    footerAction: {
      width: "100%",
      flexWrap: "wrap",
      justifyContent: "center",
      gap: "4px",
      padding: 0,
    },
  },
} as const;

/**
 * M13 Sign up is email only (owner decision 2026-11-25): the provider buttons
 * and the "or" divider are hidden here, while sign-in keeps Apple, Facebook and
 * Google. The sign-in page also passes `transferable={false}`, so a provider
 * sign-in with an unknown email cannot open an account through the back door.
 */
export const clerkSignUpAppearance = {
  ...clerkAuthPageAppearance,
  elements: {
    ...clerkAuthPageAppearance.elements,
    socialButtonsRoot: {
      display: "none",
    },
    dividerRow: {
      display: "none",
    },
  },
} as const;
