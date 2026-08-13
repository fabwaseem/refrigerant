"use server";

import { revalidatePath } from "next/cache";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { shipment } from "@/db/schema";
import { requirePermission } from "@/lib/auth/session";
import {
  createShipment,
  dispatchShipment,
  receiveShipment,
} from "@/server/shipment";

/**
 * Server actions for the shipment workflow. Transport boundary only — every service
 * below re-checks the permission it was handed.
 */

export type ActionResult =
  | { ok: true; message: string; reference?: string }
  | { ok: false; error: string };

function toResult(error: unknown): ActionResult {
  return {
    ok: false,
    error:
      error instanceof Error ? error.message : "Something went wrong. Nothing was saved.",
  };
}

async function projectOf(shipmentId: string): Promise<string> {
  const [row] = await db
    .select({ projectId: shipment.projectId })
    .from(shipment)
    .where(eq(shipment.id, shipmentId))
    .limit(1);
  if (!row) throw new Error("Unknown shipment");
  return row.projectId;
}

function revalidateShipment(reference?: string) {
  revalidatePath("/dashboard/shipments");
  if (reference) revalidatePath(`/dashboard/shipments/${reference}`);
  /* Dispatch changes whether a container may be drawn on; receipt can book a loss. */
  revalidatePath("/dashboard/containers");
}

export type CreateShipmentActionInput = {
  projectId: string;
  destinationFacilityId: string;
  transporterOrganisationId?: string;
  containerIds: string[];
  transportDocumentReference?: string;
  vehicleReference?: string;
  notes?: string;
};

export async function createShipmentAction(
  input: CreateShipmentActionInput,
): Promise<ActionResult> {
  try {
    const access = await requirePermission(input.projectId, "shipment.create");
    const record = await createShipment(access, {
      projectId: input.projectId,
      destinationFacilityId: input.destinationFacilityId,
      transporterOrganisationId: input.transporterOrganisationId || null,
      containerIds: input.containerIds,
      transportDocumentReference: input.transportDocumentReference || null,
      vehicleReference: input.vehicleReference || null,
      notes: input.notes || null,
    });

    revalidateShipment(record.shipmentReference);
    return {
      ok: true,
      message: `Shipment ${record.shipmentReference} created`,
      reference: record.shipmentReference,
    };
  } catch (error) {
    return toResult(error);
  }
}

export async function dispatchShipmentAction(
  shipmentId: string,
  input: { dispatchDate: string; transportDocumentReference?: string; vehicleReference?: string },
): Promise<ActionResult> {
  try {
    const projectId = await projectOf(shipmentId);
    const access = await requirePermission(projectId, "shipment.dispatch");
    const record = await dispatchShipment(access, shipmentId, {
      dispatchDate: new Date(input.dispatchDate),
      transportDocumentReference: input.transportDocumentReference || null,
      vehicleReference: input.vehicleReference || null,
    });

    revalidateShipment(record.shipmentReference);
    return { ok: true, message: `${record.shipmentReference} dispatched` };
  } catch (error) {
    return toResult(error);
  }
}

export type ReceiveShipmentActionInput = {
  shipmentId: string;
  receiptDate: string;
  lines: { containerId: string; receivedNetWeight: string }[];
  resolution?: "record_loss" | "raise_exception" | null;
  lossReason?: string;
};

export async function receiveShipmentAction(
  input: ReceiveShipmentActionInput,
): Promise<ActionResult & { variance?: string; exceptionReference?: string }> {
  try {
    const projectId = await projectOf(input.shipmentId);
    const access = await requirePermission(projectId, "shipment.receive");

    const result = await receiveShipment(access, input.shipmentId, {
      receiptDate: new Date(input.receiptDate),
      lines: input.lines,
      resolution: input.resolution ?? null,
      lossReason: input.lossReason || null,
    });

    revalidateShipment(result.shipmentReference);
    return {
      ok: true,
      message: `${result.shipmentReference} received`,
      variance: result.variance,
      exceptionReference: result.exceptionReference,
    };
  } catch (error) {
    return toResult(error);
  }
}
