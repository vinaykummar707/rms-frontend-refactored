import { createCrudHooks } from "@/shared/hooks/useCrud";
import type { IBusWithCameras, IBusCreate, IBusUpdate } from "@/shared/types/bus";

export const busCrud = createCrudHooks<IBusWithCameras, IBusCreate, IBusUpdate>("buses");
