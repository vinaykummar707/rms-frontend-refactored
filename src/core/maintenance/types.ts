export type MaintenanceScope = "global" | "page";

export type MaintenancePageKey =
  | "dashboard"
  | "organizations"
  | "regular-customers"
  | "regular-routes"
  | "regions"
  | "depots"
  | "buses"
  | "wifi-device"
  | "routes"
  | "route-assignments"
  | "route-configuration"
  | "stops"
  | "premade-audios"
  | "stage-audios"
  | "users"
  | "roles"
  | "fonts"
  | "settings"
  | "utility"
  | "bus-kiosk"
  | "route-editor";

export type MaintenanceKey = "__global__" | MaintenancePageKey | (string & {});

export interface MaintenanceRecord {
  key: MaintenanceKey;
  scope: MaintenanceScope;
  label: string;
  description?: string | null;
  is_enabled: boolean;
  title?: string | null;
  message?: string | null;
  estimated_end_at?: string | null;
  updated_by?: string | null;
  updated_at?: string | null;
}

export interface MaintenanceTargetDefinition {
  key: MaintenancePageKey;
  label: string;
  path: string;
  group: string;
  description: string;
}

export interface MaintenanceUpsertPayload {
  key: MaintenanceKey;
  scope: MaintenanceScope;
  label: string;
  description?: string | null;
  is_enabled: boolean;
  title?: string | null;
  message?: string | null;
  estimated_end_at?: string | null;
}

export interface ResolvedMaintenanceState {
  isGlobalActive: boolean;
  isPageActive: boolean;
  blocked: boolean;
  bypassed: boolean;
  activeScope: MaintenanceScope | null;
  activeRecord: MaintenanceRecord | null;
}
