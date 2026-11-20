import Image from "next/image";

const reasons = [
  "A spreadsheet or a tool you already pay for would do the job.",
  "The task follows fixed rules, so plain automation beats an AI agent.",
  "The process changes every week, so there is nothing stable to build on yet.",
  "The data the work depends on doesn’t exist yet.",
];

/** "When I'll tell you no." (M01 on the sunken ground, M02 on the page ground). */
export function WhenNo({ sunken = false }: { sunken?: boolean }) {
  return (
    <section
      className={sunken ? "mk-sec-no mk-sec-no--sunken" : "mk-sec-no"}
      aria-labelledby="when-no-title"
    >
      <div className="wrap mk-sec-no__grid">
        <div className="mk-sec-no__lead">
          <div className="mk-sec-hexframe mk-sec-hexframe--sm">
            <Image src="/img/destin-headshot.jpg" alt="Destin L Mincy" width={440} height={500} loading="eager" />
          </div>
          <h2 id="when-no-title" className="disp mk-sec-h2">
            When I’ll tell you no.
          </h2>
        </div>
        <div className="ink-top mk-sec-no__list">
          <ul>
            {reasons.map((reason) => (
              <li key={reason} className="hair">
                {reason}
              </li>
            ))}
          </ul>
          <p className="hair mk-sec-no__close">
            I would rather lose the project than sell you a build you don’t need.
          </p>
        </div>
      </div>
    </section>
  );
}
