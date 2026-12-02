import { requireStaff } from "@/lib/auth";
import { getProfile } from "@/lib/staffData";
import { PageHead } from "@/components/admin/ui";
import { W9Form } from "@/components/staff/StaffForms";

export const metadata = { title: "Tax info (W-9)" };

export default async function Tax() {
  const u = await requireStaff();
  const p = await getProfile(u.id);
  return (
    <>
      <PageHead title="Tax info (W-9)" sub="As an independent contractor, we need a W-9 on file to pay you and to send your 1099-NEC at year end." />
      <div className="mb-6 rounded-lg border border-black/10 bg-white p-5 text-sm leading-relaxed text-black/70">
        <p>You only need to complete this section if your yearly payments from MacroSnaps are $2,000 or greater. We will notify you when this section is required.</p>
        <p className="mt-3">If your yearly payments are less than $2,000, you need to self-report that income to the IRS. MacroSnaps&apos; EIN for self-reporting is <b>85-3270728</b>.</p>
      </div>
      <W9Form d={{ legal: p?.tax_legal_name ?? u.name, business: p?.tax_business_name ?? "", cls: p?.tax_classification ?? "", address: p?.tax_address ?? "", tinType: p?.tin_type ?? "ssn" }}
        onFile={p?.w9_signed_at ? `${p.tin_type?.toUpperCase()} ending ${p.tin_last4}, signed ${new Date(p.w9_signed_at).toLocaleDateString("en-US")}` : null} />
    </>
  );
}
