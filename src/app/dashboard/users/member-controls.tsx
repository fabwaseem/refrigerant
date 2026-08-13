"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2, UserPlus } from "lucide-react";
import { toast } from "sonner";
import { Panel } from "@/components/dashboard/page-shell";
import { Button } from "@/components/ui/button";
import { InlineAction, InlineSelect } from "@/components/dashboard/admin-form";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { setMemberRoleAction, setMemberStatusAction } from "../admin-actions";
import type { ProjectRole } from "@/lib/auth/permissions";

export const ROLES: { value: ProjectRole; label: string; detail: string }[] = [
  { value: "admin", label: "Administrator", detail: "everything, including members" },
  { value: "project_manager", label: "Project manager", detail: "reviews and approves" },
  { value: "technician", label: "Technician", detail: "records recoveries only" },
  { value: "facility_operator", label: "Facility operator", detail: "inventory and movements" },
  { value: "laboratory", label: "Laboratory", detail: "submits analyses" },
  { value: "destruction_facility", label: "Destruction facility", detail: "receipt and feed" },
  { value: "verifier", label: "Verifier", detail: "read-only, no write permission at all" },
];

export function RoleSelect({
  projectId,
  userId,
  role,
  disabled,
}: {
  projectId: string;
  userId: string;
  role: string;
  disabled?: boolean;
}) {
  return (
    <InlineSelect
      value={role}
      disabled={disabled}
      options={ROLES.map((r) => ({ value: r.value, label: r.label }))}
      onChange={(next) => setMemberRoleAction(projectId, userId, next as ProjectRole)}
    />
  );
}

export function MemberStatus({
  projectId,
  userId,
  status,
}: {
  projectId: string;
  userId: string;
  status: string;
}) {
  if (status === "active") {
    return (
      <InlineAction
        label="Revoke access"
        variant="outline"
        confirm={{
          prompt:
            "Why is this person's access being revoked? The membership is kept, not deleted — an auditor reading an old event needs the access that applied then.",
        }}
        onRun={() => setMemberStatusAction(projectId, userId, "revoked")}
      />
    );
  }

  return (
    <InlineAction
      label="Restore access"
      variant="outline"
      onRun={() => setMemberStatusAction(projectId, userId, "active")}
    />
  );
}

/**
 * Adds an existing account to the project.
 *
 * Deliberately not "invite by email": an account created because someone typed an
 * address, with no password and no sign-up, is an account nobody has proved they
 * control. People sign up themselves; this grants them a role.
 */
export function AddMember({
  projectId,
  candidates,
}: {
  projectId: string;
  candidates: { id: string; name: string; email: string; organisation: string | null }[];
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [userId, setUserId] = useState("");
  const [role, setRole] = useState<ProjectRole | "">("");
  const [pending, start] = useTransition();

  if (!open) {
    return (
      <Button
        variant="outline"
        className="h-9 gap-1.5 text-[13px]"
        onClick={() => setOpen(true)}
        disabled={candidates.length === 0}
      >
        <UserPlus className="size-3.5" strokeWidth={1.75} />
        {candidates.length === 0 ? "Everyone is a member" : "Add member"}
      </Button>
    );
  }

  return (
    <Panel title="Add member" bodyClassName="p-5">
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1.5">
          <label className="text-[12px]">Account</label>
          <Select value={userId || undefined} onValueChange={(v: string | null) => setUserId(v ?? "")}>
            <SelectTrigger className="h-9 w-full text-[13px]">
              <SelectValue placeholder="Select an existing account" />
            </SelectTrigger>
            <SelectContent>
              {candidates.map((c) => (
                <SelectItem key={c.id} value={c.id}>
                  {c.name}
                  <span className="ml-2 text-muted-foreground">{c.email}</span>
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="space-y-1.5">
          <label className="text-[12px]">Role</label>
          <Select
            value={role || undefined}
            onValueChange={(v: string | null) => setRole((v ?? "") as ProjectRole | "")}
          >
            <SelectTrigger className="h-9 w-full text-[13px]">
              <SelectValue placeholder="Select a role" />
            </SelectTrigger>
            <SelectContent>
              {ROLES.map((r) => (
                <SelectItem key={r.value} value={r.value}>
                  {r.label}
                  <span className="ml-2 text-muted-foreground">{r.detail}</span>
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      <p className="mt-3 text-[11px] leading-relaxed text-muted-foreground">
        Only accounts that already exist appear here — people sign up themselves, and
        this grants them a role. Roles carry no inheritance: each holds exactly the
        permissions listed against it, so a project manager is not automatically a
        technician.
      </p>

      <div className="mt-4 flex gap-2">
        <Button
          className="h-9 text-[13px]"
          disabled={!userId || !role || pending}
          onClick={() =>
            start(async () => {
              const result = await setMemberRoleAction(projectId, userId, role as ProjectRole);
              if (!result.ok) {
                toast.error("Not added", { description: result.error });
                return;
              }
              toast.success(result.message);
              setOpen(false);
              setUserId("");
              setRole("");
              router.refresh();
            })
          }
        >
          {pending ? <Loader2 className="size-4 animate-spin" strokeWidth={1.5} /> : null}
          Add to project
        </Button>
        <Button variant="ghost" className="h-9 text-[13px]" onClick={() => setOpen(false)}>
          Cancel
        </Button>
      </div>
    </Panel>
  );
}
