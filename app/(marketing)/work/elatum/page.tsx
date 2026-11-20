import type { Metadata } from "next";

import "@/app/styles/marketing-b.css";
import {
  CaseBuilt,
  CaseHero,
  CaseLeadImage,
  CaseNext,
  CaseProse,
  CaseResultPlaceholder,
  CaseSplit,
  CaseStack,
  CaseTaskForm,
} from "@/components/marketing/work/CaseStudy";
import { WorkPicture } from "@/components/marketing/work/WorkPicture";
import { getNextWorkProject, getWorkProject } from "@/lib/work";

export const metadata: Metadata = {
  title: "ELATUM",
  description:
    "AI guest support for short-term rental operators. It answers routine guest questions from property-specific knowledge and hands the hard ones to a human.",
};

/** M05 case study: ELATUM, my own product. */
export default function ElatumPage() {
  const project = getWorkProject("elatum");
  const next = getNextWorkProject("elatum");

  return (
    <>
      <CaseHero
        project={project}
        lede="AI guest support for short-term rental operators. It answers routine guest questions from property-specific knowledge and hands the hard ones to a human."
      />
      <CaseLeadImage project={project} />

      <CaseSplit title="The problem">
        <CaseProse>
          <p>
            Short-term rental hosts already have tools to send guests the check-in info.
            What nobody had solved was the real-time, off-script question at 11 p.m.: the
            door code that won{"’"}t take, the road that{"’"}s closed tomorrow.
            Those still land on the host.
          </p>
        </CaseProse>
      </CaseSplit>

      <CaseBuilt
        items={[
          {
            title: "Guest conversations",
            body: "Guests ask in a web chat on the property’s page, with SMS coming once carrier approval clears.",
          },
          {
            title: "A wiki the host edits",
            body: "Property knowledge lives in pages the host can edit. ELATUM answers from those, not from guesses.",
          },
          {
            title: "Escalation that gets tracked",
            body: "Anything it shouldn’t answer goes to the host as an action with a status, delivery attempts and a resolution time.",
          },
          {
            title: "Connects to Hostfully and OwnerRez",
            body: "The host connects their property management software in a few clicks. Properties and bookings sync in, read-only, so nothing gets typed twice and ELATUM never changes a reservation.",
          },
          {
            title: "A host dashboard",
            body: "Properties, conversations, how many questions it resolved, QR codes for guest chat, and wiki editing.",
          },
          {
            title: "Separate demo and live data",
            body: "A demo property, Bear Crossing Cabin, runs the full workflow without touching real guests.",
          },
        ]}
      />

      <CaseSplit title="Why this kind of fix" sunken>
        <CaseProse>
          <p>
            This is the job agents are for. Guest questions are unpredictable, written in
            plain language, and need reading and judgment. A fixed automation can{"’"}t
            do that; a person can, but not at 11 p.m. for every property.
          </p>
          <p>
            The other half is knowing when not to answer. Escalation is built in from the
            start, so the host stays in charge of anything that needs them.
          </p>
        </CaseProse>
      </CaseSplit>

      <section className="wrap cs-shots cs-shots--single" aria-label="Screenshot">
        <WorkPicture
          base={project.images.slidePortrait}
          alt="ELATUM guest conversation over a foggy forest"
          className="cs-shots__single"
          width={1080}
          height={1350}
        />
      </section>

      <CaseSplit title="What changed">
        <p className="cs-changed">
          Preparing for a first paid pilot with small property managers running roughly 3
          to 25 doors.
        </p>
        <CaseResultPlaceholder>
          [RESULT] Add pilot numbers once they{"’"}re real: share of guest questions
          resolved without the host, or a quote from a pilot host.
        </CaseResultPlaceholder>
      </CaseSplit>

      <CaseStack
        items={[
          "Python",
          "FastAPI",
          "LangGraph",
          "Claude",
          "PostgreSQL",
          "pgvector",
          "Voyage AI",
          "Twilio",
          "Clerk",
          "AWS",
        ]}
      />

      <CaseNext project={next} />
      <CaseTaskForm />
    </>
  );
}
