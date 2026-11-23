import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { listRelationshipOptions } from "@/lib/admin/search";
import { requireAdminForPage } from "@/lib/auth/require-admin";

import "@/app/styles/admin-a.css";

export const metadata: Metadata = {
  title: "New project",
};

/**
 * Top bar "New project": pick the relationship, then continue on that
 * relationship's existing project form. A plain GET form; no new action.
 */
export default async function NewProjectPickerPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requireAdminForPage();

  const options = await listRelationshipOptions();
  const raw = (await searchParams).relationship;
  const picked = Array.isArray(raw) ? raw[0] : raw;
  if (picked && options.some((o) => o.id === picked)) {
    redirect(`/admin/relationships/${picked}/projects/new`);
  }

  return (
    <div className="ad-page">
      <div className="ad-head">
        <div>
          <h1 className="disp ad-page-title">New project</h1>
          <p className="ad-page-sub">Pick the client this project is for.</p>
        </div>
      </div>

      {options.length === 0 ? (
        <p className="ad-page-sub">Create a relationship first.</p>
      ) : (
        <form className="as-form" action="/admin/projects/new" method="get">
          <div className="field">
            <label htmlFor="as-rel">Client</label>
            <select id="as-rel" name="relationship" className="select" required defaultValue="">
              <option value="" disabled>
                Choose a client
              </option>
              {options.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.name}
                </option>
              ))}
            </select>
          </div>
          <button type="submit" className="btn btn--sm btn--primary">
            Continue
          </button>
        </form>
      )}
    </div>
  );
}
