import type { Metadata } from "next";

import { pageMetadata } from "@/lib/seo";
import { site } from "@/lib/site";

import { LegalPage } from "./legal-page";

export const metadata: Metadata = pageMetadata({
  title: "Terms of service",
  description: `Terms of service for ${site.name}. Draft pending attorney review.`,
  path: "/terms",
});

/** M10 Terms. Placeholder text from the board, marked as a draft. */
export default function TermsPage() {
  return (
    <LegalPage
      title="Terms of service"
      sections={[
        "Who I am",
        "What these terms cover",
        "Proposals and contracts",
        "Payments and refunds",
        "Who owns the work",
        "Hosting and care plans",
        "Liability",
        "Changes to these terms",
        "Contact",
      ]}
    />
  );
}
