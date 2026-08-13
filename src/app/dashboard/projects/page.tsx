import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import {
  Page,
  PageHeader,
  Panel,
  Field,
  FieldGrid,
  EmptyState,
} from "@/components/dashboard/page-shell";
import { StatusBadge } from "@/components/status-badge";
import { CreateProjectForm } from "./project-forms";
import { getDashboardContext } from "@/server/context";
import { listOrganisations, listProjects } from "@/server/queries/admin";
import { humanise } from "@/lib/labels";
import { formatDate, formatKg } from "@/lib/format";

export const metadata: Metadata = { title: "Projects" };

/**
 * Live data.
 *
 * Reachable without a project membership on purpose — it is the screen you land on
 * with nothing set up, and the only route from an empty deployment to a working one.
 */
export default async function ProjectsPage() {
  const context = await getDashboardContext();
  if (!context) throw new Error("Not authenticated");

  const [projects, organisations] = await Promise.all([
    listProjects(context.user.id),
    listOrganisations(),
  ]);

  const canCreate = context.user.status === "active";

  return (
    <Page>
      <PageHeader
        title="Projects"
        meta={
          projects.length === 0
            ? "No projects yet — every operational record belongs to one"
            : `${projects.length} ${projects.length === 1 ? "project" : "projects"} you are a member of`
        }
        actions={
          <CreateProjectForm
            organisations={organisations.map((o) => ({
              id: o.id,
              name: o.tradingName ?? o.legalName,
              organisationType: o.organisationType,
            }))}
            canCreate={canCreate}
          />
        }
      />

      {projects.length === 0 ? (
        <Panel bodyClassName="p-4">
          <EmptyState
            title="Nothing here yet"
            detail={
              organisations.some((o) => o.organisationType === "proponent")
                ? "Create a project to begin. It will be created with default tolerances, and you will be its administrator."
                : "Start on the Organisations screen: a project needs a proponent — the body accountable for it — before it can exist."
            }
          />
          {!organisations.some((o) => o.organisationType === "proponent") ? (
            <div className="mt-4 flex justify-center">
              <Link
                href="/dashboard/organisations"
                className="inline-flex items-center gap-1.5 text-[13px] font-medium underline-offset-4 hover:underline"
              >
                Go to Organisations
                <ArrowRight className="size-3.5" strokeWidth={1.5} />
              </Link>
            </div>
          ) : null}
        </Panel>
      ) : (
        <div className="flex flex-col gap-4">
          {projects.map((p) => (
            <Panel
              key={p.id}
              title={
                <span className="flex items-center gap-2">
                  <span className="font-mono">{p.projectCode}</span>
                  <span className="text-muted-foreground">{p.projectName}</span>
                </span>
              }
              bodyClassName="p-5"
              action={
                <span className="flex items-center gap-2">
                  <StatusBadge status={humanise(p.memberStatus)} dot={false} />
                  <StatusBadge status={humanise(p.status)} />
                </span>
              }
            >
              <FieldGrid columns={4}>
                <Field label="Your role">{humanise(p.role)}</Field>
                <Field label="Proponent">{p.proponent ?? "—"}</Field>
                <Field label="Methodology">
                  {p.methodology} {p.methodologyVersion}
                </Field>
                <Field label="Country">{p.country}</Field>
                <Field label="Recoveries" mono>
                  {p.recoveries}
                </Field>
                <Field label="Containers" mono>
                  {p.containers}
                </Field>
                <Field label="Currently held" mono>
                  {formatKg(Number(p.held))} kg
                </Field>
                <Field label="Period">
                  {p.startDate ? formatDate(p.startDate) : "—"}
                  {p.endDate ? ` – ${formatDate(p.endDate)}` : ""}
                </Field>
              </FieldGrid>

              <div className="mt-4 flex flex-wrap gap-4 border-t pt-4 text-[12px]">
                {[
                  ["Configuration", "/dashboard/configuration"],
                  ["Members", "/dashboard/users"],
                  ["Sites & equipment", "/dashboard/locations"],
                  ["Containers", "/dashboard/containers"],
                  ["Reporting periods", "/dashboard/reporting-periods"],
                ].map(([label, href]) => (
                  <Link
                    key={href}
                    href={href}
                    className="text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
                  >
                    {label}
                  </Link>
                ))}
              </div>
            </Panel>
          ))}
        </div>
      )}
    </Page>
  );
}
