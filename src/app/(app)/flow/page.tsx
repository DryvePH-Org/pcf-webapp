import { PageHeader } from "@/components/layout/page-header";
import { WholeFlow } from "@/components/dashboard/whole-flow";
import { requireUser } from "@/lib/auth";

export default async function FlowPage() {
  await requireUser("/flow");
  return (
    <div className="space-y-6">
      <PageHeader title="How petty cash works" description="Every step of a cash advance and of a replenishment, and who does it." />
      <WholeFlow />
    </div>
  );
}
