import { WorkPageHead } from "@/components/admin/work/Crumbs";

/** A30/A31 head: "Notes / Edit" crumb, the title and the status under it. */
export function NoteHead({ crumb, title, sub }: { crumb: string; title: string; sub: string }) {
  return (
    <WorkPageHead
      crumbs={[{ label: "Notes", href: "/admin/notes" }, { label: crumb }]}
      title={title}
      sub={sub}
    />
  );
}
