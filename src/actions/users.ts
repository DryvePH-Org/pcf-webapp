"use server";

import { revalidatePath } from "next/cache";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";

import { safeDbMessage } from "@/lib/db-error";
import { actionError, type ActionResult } from "@/lib/action-result";
import { getAdminUser } from "@/lib/auth";
import { queueNotification } from "@/lib/notifications/deliver";
import {
  notifyFundAssignment,
  notifyUserAccessChanged,
  notifyUserRoleChanged,
  notifyUserWelcome,
} from "@/lib/notifications/events";
import { createAdminClient } from "@/lib/supabase/admin";
import { isRepeat, REPEAT_MESSAGE, withinLimit } from "@/lib/rate-limit";
import { createClient } from "@/lib/supabase/server";
import type { WorkflowDatabase } from "@/lib/workflow";
import { resetPasswordSchema } from "@/lib/validators/auth";
import {
  createUserSchema,
  setUserActiveSchema,
  updateUserRoleSchema,
  type CreateUserValues,
} from "@/lib/validators/user";

function validationError(error: z.ZodError): ActionResult {
  return actionError(
    "Check the highlighted fields.",
    z.flattenError(error).fieldErrors as Record<string, string[]>,
  );
}


async function heldFunds(userId: string) {
  const admin = createAdminClient();
  const { data: links, error } = await admin
    .from("fund_custodians")
    .select("fund_id")
    .eq("custodian_id", userId);
  if (error) throw error;
  if (links.length === 0) return [];
  const { data, error: fundsError } = await admin
    .from("funds")
    .select("id, name")
    .in("id", links.map((link) => link.fund_id));
  if (fundsError) throw fundsError;
  return data;
}

function heldFundsMessage(names: string[]) {
  return `This custodian still holds ${names.join(", ")}. Reassign ${names.length === 1 ? "that fund" : "those funds"} first.`;
}

export async function createUser(input: CreateUserValues): Promise<ActionResult> {
  const admin = await getAdminUser();
  if (!admin) {
    return actionError("Only administrators can create users.");
  }

  const parsed = createUserSchema.safeParse(input);
  if (!parsed.success) return validationError(parsed.error);
  const { full_name, email, password, role } = parsed.data;
  if (await isRepeat(admin.id, "user:create", { email, role })) return actionError(REPEAT_MESSAGE);

  const adminClient = createAdminClient();
  const { data, error } = await adminClient.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { full_name },
  });

  if (error || !data.user) {
    const message = error?.message ?? "Could not create the account.";
    if (/already|registered|exists/i.test(message)) {
      return actionError("An account with this email already exists.");
    }
    return actionError(message);
  }

  const { error: profileError } = await adminClient
    .from("profiles")
    .insert({ id: data.user.id, full_name, role });

  if (profileError) {
    await adminClient.auth.admin.deleteUser(data.user.id);
    return actionError(
      "Could not create the user profile. The account was rolled back.",
    );
  }

  const newUserId = data.user.id;
  queueNotification("user.welcome", () => notifyUserWelcome(newUserId, role, admin.id));
  revalidatePath("/admin/users");
  return { ok: true };
}

export async function updateUserRole(input: {
  userId: string;
  role: CreateUserValues["role"];
}): Promise<ActionResult> {
  const admin = await getAdminUser();
  if (!admin) {
    return actionError("Only administrators can change roles.");
  }
  if (input.userId === admin.id) {
    return actionError("You cannot change your own role.");
  }

  const parsed = updateUserRoleSchema.safeParse(input);
  if (!parsed.success) return validationError(parsed.error);

  if (parsed.data.role !== "custodian") {
    const held = await heldFunds(parsed.data.userId);
    if (held.length > 0) {
      return actionError(heldFundsMessage(held.map((fund) => fund.name)));
    }
  }

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("profiles")
    .update({ role: parsed.data.role })
    .eq("id", parsed.data.userId)
    .select("id")
    .maybeSingle();

  if (error) return actionError(safeDbMessage(error));
  if (!data) return actionError("User not found.");

  const changedId = parsed.data.userId;
  const newRole = parsed.data.role;
  queueNotification("user.role_changed", () =>
    notifyUserRoleChanged(changedId, newRole, admin.id),
  );
  revalidatePath("/admin/users");
  return { ok: true };
}

export async function setUserActive(input: {
  userId: string;
  isActive: boolean;
}): Promise<ActionResult> {
  const admin = await getAdminUser();
  if (!admin) {
    return actionError("Only administrators can change user access.");
  }
  if (!input.isActive && input.userId === admin.id) {
    return actionError("You cannot deactivate your own account.");
  }

  const parsed = setUserActiveSchema.safeParse(input);
  if (!parsed.success) return validationError(parsed.error);

  if (!parsed.data.isActive) {
    const held = await heldFunds(parsed.data.userId);
    if (held.length > 0) {
      return actionError(heldFundsMessage(held.map((fund) => fund.name)));
    }
  }

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("profiles")
    .update({ is_active: parsed.data.isActive })
    .eq("id", parsed.data.userId)
    .select("id")
    .maybeSingle();

  if (error) return actionError(safeDbMessage(error));
  if (!data) return actionError("User not found.");

  const changedId = parsed.data.userId;
  const active = parsed.data.isActive;
  queueNotification("user.access_changed", () =>
    notifyUserAccessChanged(changedId, active, admin.id),
  );
  revalidatePath("/admin/users");
  return { ok: true };
}

const setAlsoCustodianSchema = z.object({
  userId: z.uuid(),
  on: z.boolean(),
});

// An accounting person can also be a custodian: they can then be assigned funds and switch to work as custodian.
// Turning it off needs their funds reassigned first (the database checks it too).
export async function setAlsoCustodian(input: {
  userId: string;
  on: boolean;
}): Promise<ActionResult> {
  const admin = await getAdminUser();
  if (!admin) return actionError("Only administrators can change roles.");

  const parsed = setAlsoCustodianSchema.safeParse(input);
  if (!parsed.success) return actionError("Choose a person.");

  if (!parsed.data.on) {
    const held = await heldFunds(parsed.data.userId);
    if (held.length > 0) {
      return actionError(heldFundsMessage(held.map((fund) => fund.name)));
    }
  }

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("profiles")
    .update({ also_custodian: parsed.data.on })
    .eq("id", parsed.data.userId)
    .eq("role", "accounting")
    .select("id")
    .maybeSingle();

  if (error) return actionError(safeDbMessage(error));
  if (!data) return actionError("Only an accounting user can also be a custodian.");

  revalidatePath("/admin/users");
  revalidatePath("/admin/funds");
  return { ok: true };
}

const setCustodianFundsSchema = z.object({
  userId: z.string().uuid(),
  fundIds: z.array(z.string().uuid()).max(200),
});

export async function setCustodianFunds(input: {
  userId: string;
  fundIds: string[];
}): Promise<ActionResult> {
  const admin = await getAdminUser();
  if (!admin) return actionError("Only administrators can assign funds.");

  const parsed = setCustodianFundsSchema.safeParse(input);
  if (!parsed.success) return validationError(parsed.error);
  const { userId } = parsed.data;
  const fundIds = [...new Set(parsed.data.fundIds)];

  // Remember what this custodian held, so the change can be reported.
  const { data: funds, error: readError } = await createAdminClient()
    .from("funds")
    .select("id, name");
  if (readError) return actionError(safeDbMessage(readError));
  const { data: held, error: heldError } = await createAdminClient()
    .from("fund_custodians")
    .select("fund_id")
    .eq("custodian_id", userId);
  if (heldError) return actionError(safeDbMessage(heldError));
  const heldBefore = new Set(held.map((row) => row.fund_id));

  const supabase = await createClient();
  const { error } = await supabase.rpc("assign_custodian_funds", {
    p_user_id: userId,
    p_fund_ids: fundIds,
  });
  if (error) return actionError(safeDbMessage(error));

  const selected = new Set(fundIds);
  const added = funds.filter((fund) => selected.has(fund.id) && !heldBefore.has(fund.id));
  const removed = funds.filter((fund) => !selected.has(fund.id) && heldBefore.has(fund.id));

  if (added.length > 0 || removed.length > 0) {
    queueNotification("fund.assignment_changed", () =>
      notifyFundAssignment({
        userId,
        added: added.map((fund) => fund.name),
        removed: removed.map((fund) => fund.name),
        actorId: admin.id,
      }),
    );
  }

  revalidatePath("/admin/users");
  revalidatePath("/admin/funds");
  return { ok: true };
}

// An administrator sets a new password for someone else (for example after a
// forgotten password). Your own password is changed from the account menu.
export async function resetUserPassword(input: {
  userId: string;
  password: string;
}): Promise<ActionResult> {
  const admin = await getAdminUser();
  if (!admin) return actionError("Only administrators can reset passwords.");

  const parsed = resetPasswordSchema.safeParse(input);
  if (!parsed.success) return validationError(parsed.error);
  if (parsed.data.userId === admin.id) {
    return actionError("Change your own password from your account menu.");
  }
  if (!(await withinLimit(`password:reset:${admin.id}`, 20, 600))) {
    return actionError("Too many password resets. Wait a few minutes, then try again.");
  }

  const service = createAdminClient();
  const { data: profile } = await service
    .from("profiles")
    .select("id, full_name")
    .eq("id", parsed.data.userId)
    .maybeSingle();
  if (!profile) return actionError("User not found.");

  const { error } = await service.auth.admin.updateUserById(profile.id, {
    password: parsed.data.password,
  });
  if (error) {
    return actionError(
      error.code === "weak_password"
        ? "That password is too easy to guess. Choose a longer one."
        : "Could not reset the password. Try again.",
    );
  }

  // Record who reset whose password (never the password itself).
  await service.from("audit_log").insert({
    entity_type: "profiles",
    entity_id: profile.id,
    action: "update",
    actor_id: admin.id,
    old_data: null,
    new_data: { password: "reset by an administrator" },
  });

  return { ok: true };
}

const removeUserSchema = z.object({ userId: z.uuid() });

// Removes a person who has no history (a mistaken account, someone who never started). Anyone with requests, vouchers,
// liquidations or other records cannot be removed, because their history would lose its owner: the database refuses
// with the reason, and the person can be deactivated instead, which keeps everything.
export async function removeUser(input: { userId: string }): Promise<ActionResult> {
  const admin = await getAdminUser();
  if (!admin) return actionError("Only administrators can remove users.");
  const parsed = removeUserSchema.safeParse(input);
  if (!parsed.success) return actionError("Choose a person to remove.");
  if (parsed.data.userId === admin.id) return actionError("You cannot remove your own account.");
  if (!(await withinLimit(`user:remove:${admin.id}`, 20, 600))) return actionError("Too many removals. Wait a few minutes, then try again.");

  // The database checks everything (records, funds held, approver assignments) and removes the person from the app.
  const db = (await createClient()) as unknown as SupabaseClient<WorkflowDatabase>;
  const { error } = await db.rpc("remove_user", { p_user: parsed.data.userId });
  if (error) return actionError(safeDbMessage(error));

  // Then the sign-in account itself, so the email can be used again.
  const service = createAdminClient();
  let failed = (await service.auth.admin.deleteUser(parsed.data.userId)).error;
  if (failed) failed = (await service.auth.admin.deleteUser(parsed.data.userId)).error;
  revalidatePath("/admin/users");
  revalidatePath("/admin/funds");
  if (failed) {
    return actionError("The person was removed from the app, but their sign-in account could not be deleted. They cannot use the app. Try removing the account again from your Supabase dashboard.");
  }
  return { ok: true };
}
