import { notFound } from "next/navigation";
import { requireStaff } from "@/lib/auth";
import { q } from "@/lib/db";
import { PageHead, Empty } from "@/components/admin/ui";
import { KbMarkdown } from "@/components/KbMarkdown";

export const metadata = { title: "Knowledge base", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

const ORDER = ["Photography Guides", "Before the Shoot", "During the Shoot", "After the Shoot"];

export default async function Knowledge() {
  const u = await requireStaff();
  // Photographers and videographers, plus owners and admins for review.
  if (!["staff", "owner", "admin"].includes(u.role)) notFound();
  const rows = await q<{ id: number; title: string; body: string; category: string }[]>`select id, title, body, category from kb_articles where published order by category, sort, title`;
  const cats = [...new Set(rows.map((r) => r.category))].sort((a, b) => (ORDER.indexOf(a) + 1 || 99) - (ORDER.indexOf(b) + 1 || 99));
  return (
    <>
      <PageHead title="Knowledge base" sub="MacroSnaps' operating standards for photography and videography contractors, from preparing for an assignment through file delivery. Confidential: for your MacroSnaps assignments only." />
      {rows.length ? cats.map((c) => (
        <section key={c} className="mb-6"><h2 className="mb-2 font-serif text-2xl">{c}</h2>
          {rows.filter((r) => r.category === c).map((a) => (
            <details key={a.id} className="mb-2 rounded-lg border border-black/10 bg-white p-4"><summary className="cursor-pointer font-semibold">{a.title}</summary>
              <div className="mt-3 space-y-3 text-sm leading-relaxed text-black/80"><KbMarkdown body={a.body} /></div>
            </details>
          ))}
        </section>
      )) : <Empty>Guides will appear here soon.</Empty>}
    </>
  );
}
