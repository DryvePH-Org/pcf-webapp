import { OutstandingLiquidationNotice } from "@/components/liquidations/outstanding-notice";
import { PageHeader } from "@/components/layout/page-header";
import { RequestForm } from "@/components/requests/request-form";
import { requireUser } from "@/lib/auth";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { WorkflowDatabase } from "@/lib/workflow";
import { createClient } from "@/lib/supabase/server";

export default async function NewRequestPage() {
  const user = await requireUser("/requests/new");
  const supabase = await createClient();
  // A second advance is allowed while the first waits for liquidation; the database says when it is not.
  const blocked = await supabase.rpc("my_request_block");
  if (blocked.error)
    throw new Error("Could not check whether you can request a budget.");
  const { data, error } = await supabase.rpc("list_request_funds");
  if (error) throw new Error(error.message);
  const routesResult = await (supabase as unknown as SupabaseClient<WorkflowDatabase>).rpc("list_fund_review_routes");
  if (routesResult.error) throw new Error(routesResult.error.message);
  const flags = await (supabase as unknown as SupabaseClient<WorkflowDatabase>).rpc("fund_self_approval_flags");
  const selfAllowedFunds = new Set((flags.data ?? []).filter((flag) => flag.allowed).map((flag) => flag.fund_id));
  const selfApprovalFunds = (routesResult.data ?? [])
    .filter((route) => route.i_am_custodian && selfAllowedFunds.has(route.fund_id))
    .map((route) => route.fund_id);
  // Funds where the requester is a custodian and an approver is assigned: the approver reviews.
  const approverRoutes = Object.fromEntries(
    (routesResult.data ?? [])
      .filter((route) => route.i_am_custodian && route.approver_names.length && !selfApprovalFunds.includes(route.fund_id))
      .map((route) => [route.fund_id, route.approver_names]),
  );
  return (
    <div className="space-y-6">
      <PageHeader
        title="Request a budget"
        description="Choose a fund and explain what the budget is for."
      />
      {blocked.data ? (
        <OutstandingLiquidationNotice />
      ) : data.length ? (
        <>
          <OutstandingLiquidationNotice />
          <RequestForm funds={data} name={user.full_name} approverRoutes={approverRoutes} selfApprovalFunds={selfApprovalFunds} />
        </>
      ) : (
        <p className="rounded-xl border p-6 text-muted-foreground">
          No funds are available for requests. A fund must be active and have an
          active custodian assigned.
        </p>
      )}
    </div>
  );
}
