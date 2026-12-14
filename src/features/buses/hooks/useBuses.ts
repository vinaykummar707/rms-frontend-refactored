import { useMemo, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { busCrud } from "../api/busCrud";
import { createBusWithCameras, updateBusWithCameras } from "../services/busService";
import { sortByLatestCreated } from "@/shared/utils/dateUtils";
import { notify } from "@/core/notifications/notificationService";
import type {
  IBusCameraInput,
  IBusCreate,
  IBusUpdate,
  IBusWithCameras,
} from "@/shared/types/bus";

export function useBuses(depotId?: string, organizationId?: string) {
  const queryClient = useQueryClient();
  const [searchTerm, setSearchTerm] = useState("");

  const {
    data: busData,
    isLoading,
    isError,
    refetch,
  } = busCrud.useList({
    columns: "*, bus_cameras(*)",
    filters: {
      depot_id: depotId || "",
      ...(organizationId ? { organization_id: organizationId } : {}),
    },
    orderBy: { column: "created_at", ascending: false },
    skip: !depotId,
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
    },
  });

  const buses = useMemo<IBusWithCameras[]>(() => {
    if (!depotId) return [];
    const list = (busData?.data as IBusWithCameras[]) || [];
    const sorted = sortByLatestCreated(list);
    return sorted.map((bus) => ({
      ...bus,
      bus_cameras: [...(bus.bus_cameras || [])].sort(
        (a, b) => (a.display_order ?? 0) - (b.display_order ?? 0)
      ),
    }));
  }, [busData, depotId]);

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
