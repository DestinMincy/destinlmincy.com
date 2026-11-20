import { auth, currentUser } from "@clerk/nextjs/server";
import type { Metadata } from "next";
import { redirect } from "next/navigation";

import {
  ActivityPanel,
  CaughtUpPanel,
  OverviewErrorPanel,
  PaymentsSummaryPanel,
  ProjectProgressPanel,
  WelcomePanel,
  YourMovePanel,
} from "@/components/portal/overview/OverviewPanels";
import {
  activeProjects,
  buildActivity,
  buildMoves,
  formatLastUpdate,
  greeting,
  lastUpdateFromDestin,
  milestoneInProgress,
  movesSummary,
} from "@/components/portal/overview/model";
import { findClientMembershipByClerkUserId } from "@/lib/auth/client-membership";
import { getPortalOverview, type PortalOverview } from "@/lib/portal/queries";
import { site } from "@/lib/site";

import "@/app/styles/portal-a.css";

export const metadata: Metadata = {
  title: "Client Portal",
};

export default async function PortalPage() {
  const { userId } = await auth();

  if (!userId) {
    redirect("/sign-in?redirect_url=/portal");
  }

  const membership = await findClientMembershipByClerkUserId(userId);

  if (!membership) {
    return null; // layout handles the no-membership state
  }

  const { clientRelationshipId } = membership;

  const [user, overview] = await Promise.all([
    currentUser().catch(() => null),
    getPortalOverview(clientRelationshipId).catch((error: unknown): PortalOverview | null => {
      // The error state (P02): the page still renders, with a way to retry.
      console.error("Failed to load the portal overview", error);
      return null;
    }),
  ]);

  const now = new Date();
  const firstName = user?.firstName?.trim();
  const hello = firstName ? `${greeting(now.getHours())}, ${firstName}.` : `${greeting(now.getHours())}.`;

  if (!overview) {
    return (
      <div className="po-page">
        <header className="po-head">
          <h1 className="disp po-hello">{hello}</h1>
        </header>
        <OverviewErrorPanel email={site.email} />
      </div>
    );
  }

  const moves = buildMoves(overview);
  const projects = activeProjects(overview);
  const activity = buildActivity(overview, userId);
  const lastUpdate = lastUpdateFromDestin(overview);
  const firstVisit =
    overview.projects.length === 0 &&
    overview.gates.length === 0 &&
    overview.completedContracts.length === 0;
  const hasSide = overview.gates.length > 0 || activity.length > 0;

  const main = (
    <>
      {moves.length > 0 ? (
        <YourMovePanel moves={moves} />
      ) : firstVisit ? (
        <WelcomePanel />
      ) : (
        <CaughtUpPanel workingOn={milestoneInProgress(projects)} />
      )}
      {projects.map((project) => (
        <ProjectProgressPanel key={project.id} project={project} />
      ))}
    </>
  );

  return (
    <div className="po-page">
      <header className="po-head">
        <div>
          <h1 className="disp po-hello">{hello}</h1>
          <p className="po-summary">{movesSummary(moves.length)}</p>
        </div>
        {lastUpdate ? (
          <p className="lbl po-last">
            Last update from Destin: {formatLastUpdate(lastUpdate, now)}
          </p>
        ) : null}
      </header>

      {hasSide ? (
        <div className="po-grid">
          <div className="po-col">{main}</div>
          <div className="po-col">
            {overview.gates.length > 0 ? <PaymentsSummaryPanel gates={overview.gates} /> : null}
            {activity.length > 0 ? <ActivityPanel items={activity} /> : null}
          </div>
        </div>
      ) : (
        <div className="po-col">{main}</div>
      )}
    </div>
  );
}
