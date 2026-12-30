import { OutstandingLiquidationNotice } from "@/components/liquidations/outstanding-notice";
import { BackLink } from "@/components/shared/back-link";
import { Nothing } from "@/components/shared/glance";
import { PageHeader } from "@/components/layout/page-header";
import { RequestFlow } from "@/components/requests/request-flow";
import { requireUser } from "@/lib/auth";
import { getMessages } from "@/i18n/server";
import { Wallet } from "lucide-react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { pastRequests, readRequestMode } from "@/lib/request-mode";
import type { WorkflowDatabase } from "@/lib/workflow";
import { createClient } from "@/lib/supabase/server";
import { ask } from "@/lib/together";

export default async function NewRequestPage({ searchParams }: { searchParams: Promise<{ mode?: string }> }) {
  const supabase = await createClient();
  const workflow = supabase as unknown as SupabaseClient<WorkflowDatabase>;
  // Asked while the person is checked; the database answers with their own access.
  const asked = ask(Promise.all([
    supabase.rpc("my_request_block"),
    supabase.rpc("list_request_funds"),
    workflow.rpc("list_fund_review_routes"),
    workflow.rpc("fund_self_approval_flags"),
  ]));
  const user = await requireUser("/requests/new");
  const latestAsked = ask(supabase
    .from("budget_requests")
    .select("fund_id, amount, purpose")
    .eq("requester_id", user.id)
    .not("status", "in", "(rejected,cancelled)")
    .order("created_at", { ascending: false })
    .limit(15));
  const messages = await getMessages();
  const m = messages.requests.newPage;
  // A second advance is allowed while the first waits for liquidation; the database says when it is not.
  const [blocked, { data, error }, routesResult, flags] = await asked;
  if (blocked.error)
    throw new Error("Could not check whether you can request a budget.");
  if (error) throw new Error(error.message);
  if (routesResult.error) throw new Error(routesResult.error.message);
  const selfAllowedFunds = new Set([...(flags.data ?? []).filter((flag) => flag.allowed).map((flag) => flag.fund_id), ...user.approvesFunds]);
  const selfApprovalFunds = (routesResult.data ?? [])
    .filter((route) => route.i_am_custodian && selfAllowedFunds.has(route.fund_id))
    .map((route) => route.fund_id);
  // Funds where the requester is a custodian and an approver is assigned: the approver reviews.
  const approverRoutes = Object.fromEntries(
    (routesResult.data ?? [])
      .filter((route) => route.i_am_custodian && route.approver_names.length && !selfApprovalFunds.includes(route.fund_id))
      .map((route) => [route.fund_id, route.approver_names]),
  );
  // Their own latest requests, to ask again in one tap and to start on the fund they used last.
  const latest = await latestAsked;
  const past = pastRequests(latest.data ?? [], data.map((fund) => fund.id));
  const mode = readRequestMode((await searchParams).mode);
  return (
    <div className="mx-auto max-w-xl space-y-5">
      <BackLink href="/advances">{user.role === "requester" ? messages.shell.menu.mycash : messages.shell.menu.advances}</BackLink>
      <PageHeader title={m.title} description={m.say} />
      {blocked.data ? (
        <OutstandingLiquidationNotice />
      ) : data.length ? (
        <>
          <OutstandingLiquidationNotice />
          <RequestFlow initialMode={mode} past={past} funds={data} name={user.full_name} approverRoutes={approverRoutes} selfApprovalFunds={selfApprovalFunds} />
        </>
      ) : (
        <Nothing icon={Wallet}>{m.noFunds}</Nothing>
      )}
    </div>
  );
}
