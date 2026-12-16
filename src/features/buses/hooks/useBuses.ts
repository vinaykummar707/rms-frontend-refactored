import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { busCrud } from "../api/busCrud";
import {
  createBusWithCameras,
  fetchScopedBuses,
  updateBusWithCameras,
} from "../services/busService";
import { sortByLatestCreated } from "@/shared/utils/dateUtils";
import { notify } from "@/core/notifications/notificationService";
import type {
  IBusCameraInput,
  IBusCreate,
  IBusUpdate,
  IBusWithCameras,
} from "@/shared/types/bus";

export interface UseBusesOptions {
  createdByIds?: string[];
  isRegular?: boolean;
  skip?: boolean;
}

export function useBuses(
  depotId?: string | null,
  organizationId?: string | null,
  options: UseBusesOptions = {}
) {
  const { createdByIds = [], isRegular = false, skip = false } = options;
  const isPersonalScope = Boolean(isRegular && !depotId);
  const ownerIdsKey = createdByIds.filter(Boolean).join(",");
  const queryEnabled =
    !skip && (isPersonalScope ? ownerIdsKey.length > 0 : Boolean(depotId));

  const queryClient = useQueryClient();
  const [searchTerm, setSearchTerm] = useState("");

  const {
    data: rawBuses = [],
    isLoading,
    isError,
    refetch,
  } = useQuery<IBusWithCameras[]>({
    queryKey: [
      "scoped-buses",
      isPersonalScope ? "personal" : "depot",
      depotId || null,
      organizationId || null,
      isPersonalScope ? ownerIdsKey : null,
    ],
    queryFn: () =>
      fetchScopedBuses({
        depotId,
        organizationId,
        createdByIds,
        isPersonalScope,
      }),
    enabled: queryEnabled,
  });

  const { mutateAsync: deleteBus, isPending: isDeleting } = busCrud.useDelete();

  const createMutation = useMutation<
    IBusWithCameras,
    Error,
    { payload: IBusCreate; cameras: IBusCameraInput[] }
  >({
    mutationFn: ({ payload, cameras }) => createBusWithCameras(payload, cameras),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["buses"] });
      queryClient.invalidateQueries({ queryKey: ["scoped-buses"] });
    },
  });

  const updateMutation = useMutation<
    IBusWithCameras,
    Error,
    { id: string; payload: IBusUpdate; cameras: IBusCameraInput[] }
  >({
    mutationFn: ({ id, payload, cameras }) => updateBusWithCameras(id, payload, cameras),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["buses"] });
      queryClient.invalidateQueries({ queryKey: ["scoped-buses"] });
    },
  });

  const buses = useMemo<IBusWithCameras[]>(() => {
    if (!queryEnabled) return [];
    const sorted = sortByLatestCreated(rawBuses);
    return sorted.map((bus) => ({
      ...bus,
      bus_cameras: [...(bus.bus_cameras || [])].sort(
        (a, b) => (a.display_order ?? 0) - (b.display_order ?? 0)
      ),
    }));
  }, [rawBuses, queryEnabled]);

  const filteredBuses = useMemo(() => {
    const search = searchTerm.toLowerCase().trim();
    if (!search) return buses;
    return buses.filter((bus) => {
      if (bus.registration_number.toLowerCase().includes(search)) return true;
      if (bus.wifi_ip && bus.wifi_ip.toLowerCase().includes(search)) return true;
      if (bus.device_id && bus.device_id.toLowerCase().includes(search)) return true;
      return (bus.bus_cameras || []).some(
        (cam) =>
          cam.camera_ip.toLowerCase().includes(search) ||
          (cam.label && cam.label.toLowerCase().includes(search)) ||
          (cam.serial_number && cam.serial_number.toLowerCase().includes(search)) ||
          (cam.maker && cam.maker.toLowerCase().includes(search))
      );
    });
  }, [buses, searchTerm]);

  const handleCreate = async (
    payload: IBusCreate,
    cameras: IBusCameraInput[] = []
  ) => {
    try {
      const created = await createMutation.mutateAsync({ payload, cameras });
      notify.success(`Bus "${created.registration_number}" registered`);
      return created;
    } catch (err: any) {
      notify.error(err?.message || "Failed to register bus");
      throw err;
    }
  };

  const handleUpdate = async (
    id: string,
    payload: IBusUpdate,
    cameras: IBusCameraInput[] = []
  ) => {
    try {
      const updated = await updateMutation.mutateAsync({ id, payload, cameras });
      notify.success(`Bus "${updated.registration_number}" updated`);
      return updated;
    } catch (err: any) {
      notify.error(err?.message || "Failed to update bus");
      throw err;
    }
  };

  const handleDelete = async (bus: IBusWithCameras) => {
    try {
      await deleteBus(bus.id);
      queryClient.invalidateQueries({ queryKey: ["scoped-buses"] });
      notify.success(`Bus "${bus.registration_number}" removed`);
    } catch (err: any) {
      notify.error(err?.message || "Failed to delete bus");
      throw err;
    }
  };

  return {
    buses,
    filteredBuses,
    isLoading,
    isError,
    searchTerm,
    setSearchTerm,
    handleCreate,
    handleUpdate,
    handleDelete,
    refetch,
    isCreating: createMutation.isPending,
    isUpdating: updateMutation.isPending,
    isDeleting,
  };
}
