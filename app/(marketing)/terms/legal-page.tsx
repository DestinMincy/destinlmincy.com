import "@/app/styles/marketing-c.css";

import { LegalToc } from "./legal-toc";

function sectionId(title: string): string {
  return title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

/**
 * Shared layout for Terms (M10) and Privacy (M11). The section text is the
 * board's placeholder until the attorney-reviewed wording arrives.
 */
export function LegalPage({ title, sections }: { title: string; sections: string[] }) {
  const toc = sections.map((s) => ({ id: sectionId(s), title: s }));

  return (
    <section className="wrap ml-page">
      <LegalToc sections={toc} />
      <div>
        <h1 className="disp ml-title">{title}</h1>
        <p className="lbl tab ml-updated">Last updated [DATE]</p>
        <p className="notice notice--info ml-draft" role="note">
          Draft pending attorney review. Not yet in effect.
        </p>
        <div className="mn-prose ml-prose">
          {toc.map((s) => (
            <div key={s.id}>
              <h2 id={s.id}>{s.title}</h2>
              <p>
                [{s.title}: final wording from your attorney. Plain language, short paragraphs, no
                all-caps blocks.]
              </p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
