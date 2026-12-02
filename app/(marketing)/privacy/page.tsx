import type { Metadata } from "next";

import { pageMetadata } from "@/lib/seo";
import { site } from "@/lib/site";

import { LegalPage } from "../terms/legal-page";

export const metadata: Metadata = pageMetadata({
  title: "Privacy policy",
  description: `Privacy policy for ${site.name}. Draft pending attorney review.`,
  path: "/privacy",
});

/** M11 Privacy. Placeholder text from the board, marked as a draft. */
export default function PrivacyPage() {
  return (
    <LegalPage
      title="Privacy policy"
      sections={[
        "What I collect",
        "How I use it",
        "Contact form messages",
        "Client portal data",
        "Payments (Stripe)",
        "Signatures (DocuSign)",
        "Sign-in (Clerk)",
        "Cookies and analytics",
        "Your choices",
        "Contact",
      ]}
    />
  );
}
