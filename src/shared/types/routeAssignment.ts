import type { IBusWithCameras } from "./bus";
import type { IRoute } from "./route";

export type BulkAssignmentMode = "add" | "replace" | "remove";

export interface IBusRouteAssignment {
  id: string;
  bus_id: string;
  route_id: string;
  organization_id: string | null;
  region_id: string | null;
  depot_id: string | null;
  display_order: number;
  notes?: string | null;
  assigned_by?: string | null;
  created_at: string;
  updated_at?: string;
}

export interface IBulkAssignRoutesParams {
  busIds: string[];
  routeIds: string[];
  mode: BulkAssignmentMode;
}

export interface IBulkAssignRoutesResult {
  mode: BulkAssignmentMode;
  buses_affected: number;
  routes_targeted: number;
  inserted: number;
  deleted: number;
}

export interface IBulkAssignmentImpact {
  mode: BulkAssignmentMode;
  busesAffected: number;
  routesTargeted: number;
  toAdd: number;
  toRemove: number;
  alreadyAssigned: number;
  unchanged: number;
}

export interface IBusAssignmentSummary {
  bus: IBusWithCameras;
  routeIds: string[];
  routes: IRoute[];
  lastAssignedAt: string | null;
}
