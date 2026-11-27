export const site = {
  name: "Destin L Mincy",
  company: "Destin L Mincy Software and AI Agency",
  title: "Destin L Mincy | Software and AI Agency",
  description:
    "Custom AI agents and software for small businesses. Built by one senior operator in Maryville, Tennessee.",
  url: "https://destinlmincy.com",
  email: "dlmincy@destinlmincy.com",
  formspreeFormId: "mqenwlvv",
  links: {
    github: "https://github.com/DestinMincy",
    linkedin: "https://www.linkedin.com/in/destin-l-mincy",
    x: "https://x.com/dlmincy",
    elatum: "https://elatum.ai",
    elatumDemo: "https://demo.elatum.ai",
    calendly: "https://calendly.com/destin-mincy/15min",
  },
};

/**
 * An absolute URL on this deployment: `NEXT_PUBLIC_APP_URL` (the production
 * site when unset), no trailing slash, plus `path`.
 */
export function appUrl(path = ""): string {
  const base = (process.env.NEXT_PUBLIC_APP_URL?.trim() || site.url).replace(/\/+$/, "");
  return `${base}${path}`;
}

/** Marketing header links (Unit 17 boards). "Client sign-in" goes to the
 * portal, which sends signed-out visitors to Clerk's sign-in first. */
export const marketingNav = [
  { href: "/services", label: "Services" },
  { href: "/work", label: "Work" },
  { href: "/about", label: "About" },
  { href: "/blog", label: "Notes" },
  { href: "/portal", label: "Client sign-in" },
] as const;

export const footerColumns = [
  {
    title: "Services",
    links: [
      { href: "/services#ai-agents", label: "AI agents" },
      { href: "/services#websites", label: "Websites and web apps" },
      { href: "/services#automation", label: "Automation" },
      { href: "/services#tool-setup", label: "Tool setup" },
    ],
  },
  {
    title: "Work",
    links: [
      { href: "/work/copper-ink", label: "Copper & Ink" },
      { href: "/work/elatum", label: "ELATUM" },
      { href: "/work", label: "All work" },
    ],
  },
  {
    title: "About",
    links: [
      { href: "/about", label: "About me" },
      { href: "/blog", label: "Notes" },
      { href: "/contact", label: "Contact" },
    ],
  },
  {
    title: "Clients",
    links: [{ href: "/portal", label: "Client sign-in" }],
  },
] as const;

/** Contact topic chips (M07). `/contact?topic=<value>` preselects one. */
export const topicOptions = [
  { value: "ai-agent", label: "An AI agent" },
  { value: "website", label: "A website or web app" },
  { value: "automation", label: "An automation" },
  { value: "tool-setup", label: "Tool setup" },
  { value: "not-sure", label: "Not sure yet" },
] as const;

export type TopicValue = (typeof topicOptions)[number]["value"];
