import { supabase } from "@/integrations/supabase/client";
import { checkActiveDuplicate } from "@/shared/hooks/useCrud";
import { normalizeRegistrationNumber } from "@/shared/schemas/bus.schema";
import type {
  IBusCamera,
  IBusCameraInput,
  IBusCreate,
  IBusUpdate,
  IBusWithCameras,
} from "@/shared/types/bus";

export function mapBusMutationError(error: any): Error {
  const message = String(error?.message || "");
  const code = String(error?.code || "");

  if (code === "23505" || message.toLowerCase().includes("duplicate key")) {
    if (message.includes("idx_buses_org_registration_unique")) {
      return new Error(
        "A bus with this registration number already exists in this organization."
      );
    }
    if (message.includes("idx_buses_personal_registration_unique")) {
      return new Error(
        "A bus with this registration number already exists in your fleet."
      );
    }
    if (message.includes("idx_bus_cameras_bus_ip_unique")) {
      return new Error("Duplicate camera IP addresses cannot be attached to the same bus.");
    }
    return new Error("A duplicate record already exists.");
  }

  return error instanceof Error ? error : new Error(message || "Bus operation failed.");
}

export async function checkBusRegistrationDuplicate(
  registrationNumber: string,
  orgOrScope: string | { organizationId?: string | null; createdByIds?: string[] },
  excludeId?: string
): Promise<boolean> {
  const normalized = normalizeRegistrationNumber(registrationNumber);
  if (!normalized) return false;

  const scope =
    typeof orgOrScope === "string"
      ? { organizationId: orgOrScope }
      : orgOrScope;

  if (scope.organizationId) {
    return checkActiveDuplicate(
      "buses",
      "registration_number",
      normalized,
      { organization_id: scope.organizationId },
      excludeId,
      undefined,
      false
    );
  }

  const ownerIds = (scope.createdByIds || []).filter(Boolean);
  if (ownerIds.length === 0) return false;

  let query = supabase
    .from("buses")
    .select("id, registration_number")
    .is("organization_id", null)
    .in("created_by", ownerIds);

  if (excludeId) {
    query = query.neq("id", excludeId);
  }

  const { data, error } = await query;
  if (error) return false;
  return (data || []).some(
    (b: { registration_number?: string | null }) =>
      normalizeRegistrationNumber(b.registration_number || "") === normalized
  );
}

export async function fetchScopedBuses(options: {
  depotId?: string | null;
  organizationId?: string | null;
  createdByIds?: string[];
  isPersonalScope?: boolean;
}): Promise<IBusWithCameras[]> {
  const { depotId, organizationId, createdByIds = [], isPersonalScope } = options;

  let query = supabase
    .from("buses")
    .select("*, bus_cameras(*)")
    .order("created_at", { ascending: false });

  if (depotId) {
    query = query.eq("depot_id", depotId);
    if (organizationId) {
      query = query.eq("organization_id", organizationId);
    }
  } else if (isPersonalScope) {
    const ownerIds = createdByIds.filter(Boolean);
    if (ownerIds.length === 0) return [];
    query = query
      .is("depot_id", null)
      .is("organization_id", null)
      .in("created_by", ownerIds);
  } else {
    return [];
  }

  const { data, error } = await query;
  if (error) throw error;
  return (data || []) as IBusWithCameras[];
}

function normalizeCameraRows(busId: string, cameras: IBusCameraInput[]) {
  return cameras
    .filter((cam) => cam.camera_ip.trim().length > 0)
    .map((cam, index) => ({
      bus_id: busId,
      camera_ip: cam.camera_ip.trim(),
      label: cam.label?.trim() || null,
      serial_number: cam.serial_number?.trim() || null,
      maker: cam.maker?.trim() || null,
      stream_url: cam.stream_url?.trim() || null,
      stream_protocol: cam.stream_protocol || "hls",
      stream_status: cam.stream_status || (cam.stream_url?.trim() ? "online" : "unknown"),
      display_order: typeof cam.display_order === "number" ? cam.display_order : index,
    }));
}

export async function createBusWithCameras(
  payload: IBusCreate,
  cameras: IBusCameraInput[] = []
): Promise<IBusWithCameras> {
  const normalizedPayload: IBusCreate = {
    ...payload,
    registration_number: normalizeRegistrationNumber(payload.registration_number),
    wifi_ip: payload.wifi_ip?.trim() || null,
    device_id: payload.device_id?.trim() || null,
    active: payload.active ?? true,
  };

  const { data: createdBus, error: busError } = await supabase
    .from("buses")
    .insert(normalizedPayload)
    .select("*")
    .single();

  if (busError) {
    throw mapBusMutationError(busError);
  }

  const cameraRows = normalizeCameraRows(createdBus.id, cameras);
  if (cameraRows.length === 0) {
    return { ...(createdBus as IBusWithCameras), bus_cameras: [] };
  }

  const { data: insertedCameras, error: camError } = await supabase
    .from("bus_cameras")
    .insert(cameraRows)
    .select("*");

  if (camError) {
    // Rollback created bus so we do not leave partial state
    await supabase.from("buses").delete().eq("id", createdBus.id);
    throw mapBusMutationError(camError);
  }

  return {
    ...(createdBus as IBusWithCameras),
    bus_cameras: (insertedCameras as IBusCamera[]) || [],
  };
}

export async function updateBusWithCameras(
  id: string,
  payload: IBusUpdate,
  cameras: IBusCameraInput[] = []
): Promise<IBusWithCameras> {
  const normalizedUpdate: Record<string, any> = {
    ...payload,
    updated_at: new Date().toISOString(),
  };

  if (typeof payload.registration_number === "string") {
    normalizedUpdate.registration_number = normalizeRegistrationNumber(
      payload.registration_number
    );
  }
  if (payload.wifi_ip !== undefined) {
    normalizedUpdate.wifi_ip = payload.wifi_ip?.trim() || null;
  }
  if (payload.device_id !== undefined) {
    normalizedUpdate.device_id = payload.device_id?.trim() || null;
  }

  const { data: updatedRows, error: busError } = await supabase
    .from("buses")
    .update(normalizedUpdate)
    .eq("id", id)
    .select("*");

  if (busError) {
    throw mapBusMutationError(busError);
  }
  if (!updatedRows || updatedRows.length === 0) {
    throw new Error("Bus record was not found or is not accessible.");
  }

  const updatedBus = updatedRows[0] as IBusWithCameras;

  // Snapshot existing cameras for rollback if re-insert fails
  const { data: previousCameras, error: prevError } = await supabase
    .from("bus_cameras")
    .select("bus_id, camera_ip, label, serial_number, maker, stream_url, stream_protocol, stream_status, display_order")
    .eq("bus_id", id)
    .order("display_order", { ascending: true });

  if (prevError) {
    throw mapBusMutationError(prevError);
  }

  const { error: deleteError } = await supabase
    .from("bus_cameras")
    .delete()
    .eq("bus_id", id);

  if (deleteError) {
    throw mapBusMutationError(deleteError);
  }

  const cameraRows = normalizeCameraRows(id, cameras);
  if (cameraRows.length === 0) {
    return { ...updatedBus, bus_cameras: [] };
  }

  const { data: insertedCameras, error: insertError } = await supabase
    .from("bus_cameras")
    .insert(cameraRows)
    .select("*");

  if (insertError) {
    if (previousCameras && previousCameras.length > 0) {
      await supabase.from("bus_cameras").insert(previousCameras);
    }
    throw mapBusMutationError(insertError);
  }

  return {
    ...updatedBus,
    bus_cameras: (insertedCameras as IBusCamera[]) || [],
  };
}
