/**
 * schema.org structured data as a JSON-LD script tag (see lib/seo.ts). `<` is
 * escaped so a value can never close the script tag early (Next's JSON-LD
 * guide); note titles come from the admin.
 */
export function JsonLd({ data }: { data: object }) {
  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{ __html: JSON.stringify(data).replace(/</g, "\\u003c") }}
    />
  );
}
