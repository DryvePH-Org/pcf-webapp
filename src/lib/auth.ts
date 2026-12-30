import { cache } from "react";
import { redirect } from "next/navigation";
import { connection } from "next/server";

import { canAccessRoute, type Role } from "@/lib/permissions";
import { readLang, type Lang } from "@/i18n";
import { readPet, type PetSettings } from "@/lib/pet";
import { createClient } from "@/lib/supabase/server";

export type CurrentUser = {
  id: string;
  full_name: string;
  // the role they are working in (an accounting person who is also a custodian switches between the two)
  role: Role;
  // the other role they can switch to, if any
  otherRole: Role | null;
  // their pet in the app (Chewy unless they changed it)
  pet: PetSettings;
  // their own language; null follows the app's default
  language: Lang | null;
  // Quick or Normal, the last liquidation form they picked
  liquidationMode: "quick" | "normal" | null;
  // the funds they hold as a custodian and approve too
  approvesFunds: readonly string[];
};

export const getCurrentUser = cache(async (): Promise<CurrentUser | null> => {
  // Supabase auth checks token expiry with Date.now(); defer past prerendering.
  await connection();
  const supabase = await createClient();

  // The signed-in person comes from the token, checked locally against the project's signing keys (no network
  // call). The profile is read on every page, so a deactivated account loses access at once.
  const { data: claims } = await supabase.auth.getClaims();
  const userId = claims?.claims?.sub;
  if (!userId) return null;

  const { data: profile } = await supabase
    .from("profiles")
    .select("id, full_name, role, is_active, pet, also_custodian, acting_as_custodian, language, liquidation_mode, fund_custodians(fund_id, is_approver)")
    .eq("id", userId)
    .single();

  if (!profile || !profile.is_active) return null;

  // The same rule as app_role() in the database.
  const both = profile.role === "accounting" && profile.also_custodian;
  const asCustodian = both && profile.acting_as_custodian;
  return {
    id: profile.id,
    full_name: profile.full_name,
    role: asCustodian ? "custodian" : profile.role,
    otherRole: both ? (asCustodian ? "accounting" : "custodian") : null,
    pet: readPet(profile.pet),
    language: readLang(profile.language),
    liquidationMode: profile.liquidation_mode === "quick" || profile.liquidation_mode === "normal" ? profile.liquidation_mode : null,
    approvesFunds: profile.role === "custodian" ? profile.fund_custodians.filter((link) => link.is_approver).map((link) => link.fund_id) : [],
  };
});

export async function requireUser(pathname: string): Promise<CurrentUser> {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (!canAccessRoute(user.role, pathname)) redirect("/dashboard");
  return user;
}

// Administrators and accounting may ask Grokbot to read a sheet now.
export async function getSheetReaderUser(): Promise<CurrentUser | null> {
  const user = await getCurrentUser();
  return user && (user.role === "admin" || user.role === "accounting") ? user : null;
}

export async function getAdminUser(): Promise<CurrentUser | null> {
  const user = await getCurrentUser();
  return user?.role === "admin" ? user : null;
}
