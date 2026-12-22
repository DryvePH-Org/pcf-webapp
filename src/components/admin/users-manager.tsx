"use client";

import { useOptimistic, useState } from "react";
import { usePending } from "@/lib/use-single-flight";
import { useGuardedTransition } from "@/lib/use-single-flight";
import { useRouter } from "next/navigation";
import { Plus, Users } from "lucide-react";
import { toast } from "sonner";

import { removeUser, setAlsoCustodian, setUserActive, updateUserRole } from "@/actions/users";
import { AssignFundsDialog } from "@/components/admin/assign-funds-dialog";
import { DefaultLanguage } from "@/components/admin/default-language";
import { ResetPasswordDialog } from "@/components/admin/reset-password-dialog";
import type { FundAssignmentOption, UserRow } from "@/components/admin/types";
import { UserFormDialog } from "@/components/admin/user-form-dialog";
import { PageHeader } from "@/components/layout/page-header";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { EmptyState } from "@/components/shared/empty-state";
import type { Lang } from "@/i18n";
import {
  ResponsiveList,
  type ResponsiveListColumn,
} from "@/components/shared/responsive-list";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { ALL_ROLES, ROLE_LABELS, type Role } from "@/lib/permissions";

const roleItems = ALL_ROLES.map((role) => ({
  value: role,
  label: ROLE_LABELS[role],
}));

export function UsersManager({
  users,
  funds,
  currentUserId,
  defaultLanguage,
}: {
  users: UserRow[];
  funds: FundAssignmentOption[];
  currentUserId: string;
  defaultLanguage: Lang;
}) {
  const router = useRouter();
  const [formOpen, setFormOpen] = useState(false);
  const [deactivating, setDeactivating] = useState<UserRow | null>(null);
  const [assigning, setAssigning] = useState<UserRow | null>(null);
  const [resetting, setResetting] = useState<UserRow | null>(null);
  const [removing, setRemoving] = useState<UserRow | null>(null);
  const [pending, setPending, isBusy] = usePending();

  async function setActive(user: UserRow, isActive: boolean) {
    if (isBusy()) return;
    setPending(true);
    const result = await setUserActive({ userId: user.id, isActive });
    setPending(false);

    if (!result.ok) {
      toast.error(result.error);
      return;
    }

    setDeactivating(null);
    toast.success(isActive ? "User activated" : "User deactivated");
    router.refresh();
  }

  async function remove(user: UserRow) {
    if (isBusy()) return;
    setPending(true);
    const result = await removeUser({ userId: user.id });
    setPending(false);
    setRemoving(null);
    if (!result.ok) {
      toast.error(result.error);
      return;
    }
    toast.success(`${user.full_name} was removed`);
    router.refresh();
  }

  const columns: ResponsiveListColumn<UserRow>[] = [
    {
      key: "name",
      header: "Name",
      cell: (user) => (
        <div className="flex items-center gap-2">
          <span className="font-medium">{user.full_name}</span>
          {user.id === currentUserId ? (
            <Badge variant="outline">You</Badge>
          ) : null}
        </div>
      ),
    },
    {
      key: "email",
      header: "Email",
      cell: (user) => (
        <span className="text-muted-foreground">{user.email}</span>
      ),
    },
    {
      key: "role",
      header: "Role",
      cell: (user) => (
        <RoleSelect
          user={user}
          disabled={user.id === currentUserId}
          onChanged={() => router.refresh()}
        />
      ),
    },
    {
      key: "funds",
      header: "Funds",
      cell: (user) => <FundsCell user={user} onAssign={() => setAssigning(user)} onChanged={() => router.refresh()} />,
    },
    {
      key: "status",
      header: "Status",
      cell: (user) => <UserStatus user={user} />,
    },
    {
      key: "joined",
      header: "Joined",
      cell: (user) => (
        <span className="text-muted-foreground">{user.joined}</span>
      ),
    },
    {
      key: "actions",
      header: "",
      headerClassName: "w-0",
      className: "text-right",
      cell: (user) =>
        user.id === currentUserId ? null : (
          <div className="flex justify-end gap-2">
            <Button variant="outline" size="sm" onClick={() => setResetting(user)}>
              Reset password
            </Button>
            {user.is_active ? (
              <Button
                variant="destructive"
                size="sm"
                onClick={() => setDeactivating(user)}
              >
                Deactivate
              </Button>
            ) : (
              <Button
                variant="secondary"
                size="sm"
                disabled={pending}
                onClick={() => void setActive(user, true)}
              >
                Activate
              </Button>
            )}
            <Button variant="outline" size="sm" className="border-destructive/40 text-destructive hover:bg-destructive/10 hover:text-destructive" onClick={() => setRemoving(user)}>
              Remove
            </Button>
          </div>
        ),
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Users"
        description="Manage accounts, roles, and access."
        actions={
          <Button onClick={() => setFormOpen(true)}>
            <Plus />
            New user
          </Button>
        }
      />

      <DefaultLanguage value={defaultLanguage} />

      <ResponsiveList
        rows={users}
        columns={columns}
        getRowKey={(user) => user.id}
        renderCard={(user) => (
          <Card>
            <CardContent className="space-y-3">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="flex items-center gap-2 font-medium">
                    <span className="truncate">{user.full_name}</span>
                    {user.id === currentUserId ? (
                      <Badge variant="outline">You</Badge>
                    ) : null}
                  </p>
                  <p className="truncate text-sm text-muted-foreground">
                    {user.email}
                  </p>
                </div>
                <UserStatus user={user} />
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <RoleSelect
                  user={user}
                  disabled={user.id === currentUserId}
                  onChanged={() => router.refresh()}
                />
                {user.id === currentUserId ? null : (
                  <Button variant="outline" size="sm" onClick={() => setResetting(user)}>
                    Reset password
                  </Button>
                )}
                {user.id === currentUserId ? null : user.is_active ? (
                  <Button
                    variant="destructive"
                    size="sm"
                    onClick={() => setDeactivating(user)}
                  >
                    Deactivate
                  </Button>
                ) : (
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={pending}
                    onClick={() => void setActive(user, true)}
                  >
                    Activate
                  </Button>
                )}
                {user.id === currentUserId ? null : (
                  <Button variant="outline" size="sm" className="border-destructive/40 text-destructive hover:bg-destructive/10 hover:text-destructive" onClick={() => setRemoving(user)}>
                    Remove
                  </Button>
                )}
              </div>

              {user.role === "custodian" || user.role === "accounting" ? (
                <FundsCell user={user} onAssign={() => setAssigning(user)} onChanged={() => router.refresh()} />
              ) : null}

              <p className="text-xs text-muted-foreground">
                Joined {user.joined}
              </p>
            </CardContent>
          </Card>
        )}
        empty={
          <EmptyState
            icon={Users}
            title="No users yet"
            description="Create accounts for the custodian, approver, and accounting team."
          />
        }
      />

      {formOpen ? (
        <UserFormDialog
          open
          onOpenChange={setFormOpen}
          onSaved={(user) => {
            toast.success(`Account created for ${user.full_name}`);
            router.refresh();
          }}
        />
      ) : null}

      {assigning ? (
        <AssignFundsDialog
          key={assigning.id}
          open
          user={assigning}
          funds={funds}
          onOpenChange={(next) => {
            if (!next) setAssigning(null);
          }}
          onSaved={() => {
            toast.success("Funds updated");
            router.refresh();
          }}
        />
      ) : null}

      {resetting ? (
        <ResetPasswordDialog
          key={resetting.id}
          open
          user={resetting}
          onOpenChange={(next) => {
            if (!next) setResetting(null);
          }}
        />
      ) : null}

      <ConfirmDialog
        open={removing !== null}
        onOpenChange={(next) => {
          if (!next) setRemoving(null);
        }}
        title="Remove this user?"
        description={
          removing
            ? `${removing.full_name} (${removing.email}) is deleted completely, and their email can be used again. This cannot be undone. Anyone who has made requests, vouchers or liquidations cannot be removed, because their history would be lost: for them, use Deactivate, which keeps everything.`
            : ""
        }
        confirmLabel="Remove user"
        destructive
        pending={pending}
        onConfirm={() => {
          if (removing) void remove(removing);
        }}
      />

      <ConfirmDialog
        open={deactivating !== null}
        onOpenChange={(next) => {
          if (!next) setDeactivating(null);
        }}
        title="Deactivate user?"
        description={
          deactivating
            ? `${deactivating.full_name} can no longer sign in. Their records stay intact.`
            : ""
        }
        confirmLabel="Deactivate"
        destructive
        pending={pending}
        onConfirm={() => {
          if (deactivating) void setActive(deactivating, false);
        }}
      />
    </div>
  );
}

function FundsCell({
  user,
  onAssign,
  onChanged,
}: {
  user: UserRow;
  onAssign: () => void;
  onChanged: () => void;
}) {
  const holdsFunds = user.role === "custodian" || (user.role === "accounting" && user.also_custodian);
  if (user.role === "accounting" && user.is_active) {
    return (
      <div className="flex flex-wrap items-center gap-2">
        {holdsFunds ? <FundList user={user} onAssign={onAssign} /> : null}
        <AlsoCustodianButton user={user} onChanged={onChanged} />
      </div>
    );
  }
  if (!holdsFunds) {
    return <span className="text-muted-foreground">—</span>;
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      <FundList user={user} onAssign={onAssign} />
    </div>
  );
}

function FundList({ user, onAssign }: { user: UserRow; onAssign: () => void }) {
  return (
    <>
      <span className={user.funds.length ? "text-sm" : "text-sm text-muted-foreground"}>
        {user.funds.length ? user.funds.join(", ") : "No funds assigned"}
      </span>
      {user.is_active ? (
        <Button variant="outline" size="sm" onClick={onAssign}>
          {user.funds.length ? "Change" : "Assign"}
        </Button>
      ) : null}
    </>
  );
}

// An accounting person can also be a custodian: they hold funds and switch roles from their menu.
function AlsoCustodianButton({ user, onChanged }: { user: UserRow; onChanged: () => void }) {
  const [pending, startTransition] = useGuardedTransition();
  const on = !user.also_custodian;

  return (
    <Button
      variant={on ? "outline" : "ghost"}
      size="sm"
      disabled={pending}
      onClick={() =>
        startTransition(async () => {
          const result = await setAlsoCustodian({ userId: user.id, on });
          if (!result.ok) {
            toast.error(result.error);
            return;
          }
          toast.success(on ? `${user.full_name} can now also be a custodian` : `${user.full_name} is accounting only`);
          onChanged();
        })
      }
    >
      {pending ? "Saving..." : on ? "Make also a custodian" : "Remove custodian role"}
    </Button>
  );
}

function UserStatus({ user }: { user: UserRow }) {
  return user.is_active ? (
    <Badge variant="secondary">Active</Badge>
  ) : (
    <Badge variant="outline">Inactive</Badge>
  );
}

function RoleSelect({
  user,
  disabled,
  onChanged,
}: {
  user: UserRow;
  disabled: boolean;
  onChanged: () => void;
}) {
  const [role, setRole] = useOptimistic(user.role);
  const [pending, startTransition] = useGuardedTransition();

  function change(next: Role) {
    if (next === role) return;
    startTransition(async () => {
      setRole(next);
      const result = await updateUserRole({ userId: user.id, role: next });

      if (!result.ok) {
        toast.error(result.error);
        return;
      }

      toast.success("Role updated");
      onChanged();
    });
  }

  return (
    <Select
      value={role}
      onValueChange={(next) => {
        if (next) change(next as Role);
      }}
      items={roleItems}
      disabled={disabled || pending}
    >
      <SelectTrigger size="sm" className="min-w-28" aria-label="Role">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {roleItems.map((item) => (
          <SelectItem key={item.value} value={item.value}>
            {item.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
