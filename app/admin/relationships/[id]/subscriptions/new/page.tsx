import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { NewSubscriptionForm } from "@/components/admin/billing/NewSubscriptionForm";
import { PageHead } from "@/components/admin/contracts/PageHead";
import { requireAdminForPage } from "@/lib/auth/require-admin";
import { getRelationshipIdentity } from "@/lib/client-work/queries";
import { prisma } from "@/lib/db/client";

import "@/app/styles/admin-c.css";

export const metadata: Metadata = {
  title: "New subscription",
};

interface NewSubscriptionPageProps {
  params: Promise<{ id: string }>;
}

export default async function NewSubscriptionPage({ params }: NewSubscriptionPageProps) {
  await requireAdminForPage();

  const { id } = await params;
  const [relationship, sites, projects] = await Promise.all([
    getRelationshipIdentity(id),
    prisma.applicationSite.findMany({
      where: { clientRelationshipId: id },
      orderBy: { name: "asc" },
      select: { id: true, name: true },
    }),
    prisma.project.findMany({
      where: { clientRelationshipId: id },
      orderBy: { createdAt: "desc" },
      select: { id: true, name: true },
    }),
  ]);

  if (!relationship) {
    notFound();
  }

  const base = `/admin/relationships/${id}`;

  return (
    <div className="ad-page">
      <PageHead
        crumbs={[
          { label: "Relationships", href: "/admin/relationships" },
          { label: relationship.name, href: base },
          { label: "Subscriptions", href: `${base}/subscriptions` },
          { label: "New" },
        ]}
        title="New subscription"
        sub={relationship.name}
      />

      <div className="ac-formcol">
        <NewSubscriptionForm
          clientRelationshipId={id}
          sites={sites.map((site) => ({ value: `site:${site.id}`, label: site.name }))}
          projects={projects.map((project) => ({ value: `project:${project.id}`, label: project.name }))}
        />
      </div>
    </div>
  );
}
