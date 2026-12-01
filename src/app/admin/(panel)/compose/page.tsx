import { requireUser } from "@/lib/auth";
import { PageHead, Card } from "@/components/admin/ui";
import ComposeForm from "@/components/admin/ComposeForm";

export const metadata = { title: "Send email" };

export default async function Compose({ searchParams }: { searchParams: Promise<{ to?: string; subject?: string; message?: string }> }) {
  await requireUser();
  const sp = await searchParams;
  return (
    <>
      <PageHead title="Send email" sub="Write a branded email to any client or contractor. Replies come back to the team inbox." />
      <Card className="max-w-2xl">
        <ComposeForm defaults={{ to: sp.to ?? "", subject: sp.subject ?? "", message: sp.message ?? "" }} />
      </Card>
    </>
  );
}
