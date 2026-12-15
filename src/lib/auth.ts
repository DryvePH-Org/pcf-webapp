import { cache } from "react";
import { redirect } from "next/navigation";
import { connection } from "next/server";

import { canAccessRoute, type Role } from "@/lib/permissions";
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
    .select("id, full_name, role, is_active, pet, also_custodian, acting_as_custodian")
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
