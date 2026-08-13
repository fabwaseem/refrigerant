import "server-only";
import { and, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  container,
  materialEvent,
  materialMovement,
  project,
  projectConfig,
  reportingPeriod,
} from "@/db/schema";
import { recordAudit } from "@/lib/audit";
import { formatDecimal, parseDecimal, type Decimal } from "@/lib/decimal";
import type { ProjectAccess } from "@/lib/auth/session";

/**
 * The ledger posting primitive.
 *
 * Everything that moves refrigerant goes through here — recovery acceptance, receipt,
 * transfer, consolidation, split, loss, dispatch and destruction feed. Implements
 * LINEAGE_AND_MASS_BALANCE_SPEC §3.
 *
 * Two properties matter more than anything else in this file:
 *
 *  1. **SERIALIZABLE.** Rules 5–7 aggregate across rows this transaction has not
 *     locked. Under READ COMMITTED, two operators transferring out of the same
 *     cylinder would both read a sufficient balance and both commit, overdrawing it.
 *     Serializable turns that into a detectable conflict.
 *  2. **Atomicity.** The event, its movement lines, the container cache updates and
 *     the audit record commit together or not at all (plan §19).
 */

export class LedgerError extends Error {
  readonly status = 422;
  constructor(
    message: string,
    readonly code: string,
  ) {
    super(message);
    this.name = "LedgerError";
  }
}

export type MovementLineInput = {
  sourceContainerId?: string | null;
  destinationContainerId?: string | null;
  /** Decimal string preferred; numbers are accepted from UI input only. */
  quantity: string | number;
  lossQuantity?: string | number | null;
  lossReason?: string | null;
  refrigerantId?: string | null;
  recoveryEventId?: string | null;
};

export type PostEventInput = {
  access: ProjectAccess;
  eventType:
    | "recovery_input"
    | "receipt"
    | "weigh"
    | "transfer"
    | "consolidation"
    | "split"
    | "relocation"
    | "sample_withdrawal"
    | "leakage"
    | "adjustment"
    | "dispatch"
    | "receipt_at_destruction"
    | "destruction_feed"
    | "correction";
  occurredAt: Date;
  reportingPeriodId?: string | null;
  locationId?: string | null;
  operatorName?: string | null;
  sourceReference?: string | null;
  notes?: string | null;
  reversesEventId?: string | null;
  lines: MovementLineInput[];
};

export type PostedEvent = {
  id: string;
  eventReference: string;
};

export async function postMaterialEvent(
  input: PostEventInput,
): Promise<PostedEvent> {
  if (input.lines.length === 0) {
    throw new LedgerError("A material event must have at least one line", "no_lines");
  }

  // Retry once on a serialization conflict — under contention Postgres aborts one of
  // the transactions, and the correct response is to replay it, not to fail the user.
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      return await attemptPost(input);
    } catch (error) {
      if (isSerializationFailure(error) && attempt < 2) continue;
      throw error;
    }
  }
  throw new LedgerError(
    "Could not post the event because of concurrent activity on these containers",
    "serialization_conflict",
  );
}

function isSerializationFailure(error: unknown): boolean {
  let current: unknown = error;
  for (let depth = 0; current && depth < 8; depth += 1) {
    const code = (current as { code?: string }).code;
    // 40001 serialization_failure, 40P01 deadlock_detected
    if (code === "40001" || code === "40P01") return true;
    current = (current as { cause?: unknown }).cause;
  }
  return false;
}

async function attemptPost(input: PostEventInput): Promise<PostedEvent> {
  const { access } = input;

  return db.transaction(
    async (tx) => {
      /* ---- Rule 1: the project must be active ------------------------------- */
      const [proj] = await tx
        .select({ status: project.status })
        .from(project)
        .where(eq(project.id, access.projectId))
        .limit(1);

      if (!proj) throw new LedgerError("Unknown project", "unknown_project");
      if (proj.status !== "active" && proj.status !== "reporting") {
        throw new LedgerError(
          `Project is ${proj.status} and cannot receive transactions`,
          "project_not_active",
        );
      }

      /* ---- Rule 1b: the period must accept writes --------------------------- */
      const periodId = input.reportingPeriodId ?? (await resolvePeriod(tx, access.projectId, input.occurredAt));

      if (periodId) {
        const [period] = await tx
          .select({ status: reportingPeriod.status })
          .from(reportingPeriod)
          .where(eq(reportingPeriod.id, periodId))
          .limit(1);

        if (period && period.status !== "open" && period.status !== "under_review") {
          throw new LedgerError(
            `Reporting period is ${period.status}; material records cannot be changed`,
            "period_locked",
          );
        }
      }

      const [config] = await tx
        .select()
        .from(projectConfig)
        .where(eq(projectConfig.projectId, access.projectId))
        .limit(1);

      const blockOverCapacity = config?.blockOverCapacity ?? true;

      /* ---- Parse every quantity exactly, once ------------------------------- */
      const lines = input.lines.map((line, index) => ({
        index,
        sourceContainerId: line.sourceContainerId ?? null,
        destinationContainerId: line.destinationContainerId ?? null,
        quantity: parseDecimal(line.quantity),
        lossQuantity: parseDecimal(line.lossQuantity ?? 0),
        lossReason: line.lossReason ?? null,
        refrigerantId: line.refrigerantId ?? null,
        recoveryEventId: line.recoveryEventId ?? null,
      }));

      for (const line of lines) {
        if (line.quantity < 0n || line.lossQuantity < 0n) {
          throw new LedgerError("Quantities cannot be negative", "negative_quantity");
        }
        if (!line.sourceContainerId && !line.destinationContainerId) {
          throw new LedgerError(
            `Line ${line.index + 1} touches no container`,
            "line_touches_nothing",
          );
        }
        if (
          line.sourceContainerId &&
          line.sourceContainerId === line.destinationContainerId
        ) {
          throw new LedgerError(
            `Line ${line.index + 1} has the same source and destination`,
            "source_equals_destination",
          );
        }
      }

      /* ---- Rule 5: sources must hold what is being removed ------------------ */
      const withdrawals = new Map<string, Decimal>();
      for (const line of lines) {
        if (!line.sourceContainerId) continue;
        const total = (withdrawals.get(line.sourceContainerId) ?? 0n) +
          line.quantity + line.lossQuantity;
        withdrawals.set(line.sourceContainerId, total);
      }

      for (const [containerId, required] of withdrawals) {
        const available = await balanceOf(tx, containerId);
        if (required > available) {
          const info = await containerLabel(tx, containerId);
          throw new LedgerError(
            `${info} holds ${formatDecimal(available)} kg — cannot remove ${formatDecimal(required)} kg`,
            "insufficient_balance",
          );
        }
      }

      /* ---- Rules 6 & 8: destinations must be open and have room ------------- */
      const deposits = new Map<string, Decimal>();
      for (const line of lines) {
        if (!line.destinationContainerId) continue;
        deposits.set(
          line.destinationContainerId,
          (deposits.get(line.destinationContainerId) ?? 0n) + line.quantity,
        );
      }

      for (const [containerId, incoming] of deposits) {
        const [target] = await tx
          .select({
            code: container.containerCode,
            capacity: container.maximumCapacity,
            status: container.status,
          })
          .from(container)
          .where(eq(container.id, containerId))
          .limit(1);

        if (!target) throw new LedgerError("Unknown destination container", "unknown_container");

        if (target.status === "closed" || target.status === "damaged") {
          throw new LedgerError(
            `Container ${target.code} is ${target.status} and cannot receive material`,
            "container_unavailable",
          );
        }

        const resulting = (await balanceOf(tx, containerId)) + incoming;
        const capacity = parseDecimal(target.capacity);

        if (resulting > capacity) {
          const message =
            `Container ${target.code} would hold ${formatDecimal(resulting)} kg, ` +
            `exceeding its ${formatDecimal(capacity)} kg capacity`;
          if (blockOverCapacity) {
            throw new LedgerError(message, "over_capacity");
          }
        }
      }

      /* ---- Rule 7: conservation ---------------------------------------------
         There is deliberately no check here.

         A movement line carries ONE quantity: the source is debited
         `quantity + lossQuantity`, the destination credited `quantity`. An event
         whose inputs do not equal its outputs plus losses cannot be expressed in
         this model, so validating it would be checking an invariant the data
         structure already guarantees.

         The reconciliation an operator actually performs — "sources totalled
         40.3 kg, the tank received 40.1 kg, where did 0.2 kg go?" — happens when
         the lines are CONSTRUCTED, in the transfer service, because only there do
         the two independent measurements exist. `toleranceTransferKg` is consumed
         at that boundary, not here.

         `project_unaccounted_mass()` asserts the invariant across the whole
         project, and is exercised by the test suite after every scenario.        */

      /* ---- Write ------------------------------------------------------------ */
      const [{ reference }] = (
        await tx.execute(
          sql`SELECT next_reference(${access.projectId}::uuid, ${referencePrefix(input.eventType)}) AS reference`,
        )
      ).rows as unknown as { reference: string }[];

      const [event] = await tx
        .insert(materialEvent)
        .values({
          eventReference: reference,
          projectId: access.projectId,
          reportingPeriodId: periodId,
          eventType: input.eventType,
          occurredAt: input.occurredAt,
          locationId: input.locationId ?? null,
          performedBy: access.user.id,
          operatorName: input.operatorName ?? access.user.name,
          sourceReference: input.sourceReference ?? null,
          notes: input.notes ?? null,
          reversesEventId: input.reversesEventId ?? null,
          status: "posted",
          postedAt: new Date(),
          createdBy: access.user.id,
        })
        .returning({ id: materialEvent.id, eventReference: materialEvent.eventReference });

      await tx.insert(materialMovement).values(
        lines.map((line, i) => ({
          eventId: event.id,
          lineNumber: i + 1,
          sourceContainerId: line.sourceContainerId,
          destinationContainerId: line.destinationContainerId,
          quantity: formatDecimal(line.quantity),
          lossQuantity: formatDecimal(line.lossQuantity),
          lossReason: line.lossReason,
          refrigerantId: line.refrigerantId,
          recoveryEventId: line.recoveryEventId,
        })),
      );

      /* Refresh the presentation caches. These are never read for accounting. */
      for (const containerId of new Set([...withdrawals.keys(), ...deposits.keys()])) {
        const balance = await balanceOf(tx, containerId);
        await tx
          .update(container)
          .set({ status: balance > 0n ? "in_use" : "empty" })
          .where(and(eq(container.id, containerId), eq(container.status, balance > 0n ? "empty" : "in_use")));
      }

      await recordAudit(tx, {
        projectId: access.projectId,
        actor: { id: access.user.id, label: access.user.name },
        action: "movement.post",
        entityType: "material_event",
        entityId: event.id,
        newValue: {
          reference: event.eventReference,
          eventType: input.eventType,
          occurredAt: input.occurredAt.toISOString(),
          lines: lines.map((l) => ({
            source: l.sourceContainerId,
            destination: l.destinationContainerId,
            quantity: formatDecimal(l.quantity),
            loss: formatDecimal(l.lossQuantity),
          })),
        },
      });

      return event;
    },
    { isolationLevel: "serializable" },
  );
}

/* -------------------------------------------------------------------------- */

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

/** Always via the SQL function — never summed in JavaScript. */
async function balanceOf(tx: Tx, containerId: string): Promise<Decimal> {
  const result = await tx.execute(
    sql`SELECT container_balance(${containerId}::uuid) AS balance`,
  );
  const raw = (result.rows[0] as { balance: string | null })?.balance;
  return parseDecimal(raw ?? "0");
}

async function containerLabel(tx: Tx, containerId: string): Promise<string> {
  const [row] = await tx
    .select({ code: container.containerCode })
    .from(container)
    .where(eq(container.id, containerId))
    .limit(1);
  return row ? `Container ${row.code}` : "Container";
}

/** Finds the period whose range covers the event date. */
async function resolvePeriod(
  tx: Tx,
  projectId: string,
  occurredAt: Date,
): Promise<string | null> {
  const result = await tx.execute(sql`
    SELECT id FROM reporting_period
    WHERE project_id = ${projectId}::uuid
      AND ${occurredAt.toISOString()}::date BETWEEN period_start AND period_end
    LIMIT 1
  `);
  return (result.rows[0] as { id: string } | undefined)?.id ?? null;
}

function referencePrefix(eventType: PostEventInput["eventType"]): string {
  return eventType === "recovery_input" ? "MR" : "M";
}
