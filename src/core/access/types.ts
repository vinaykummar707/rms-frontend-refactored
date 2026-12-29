export type CanonicalRoleName =
  | "master"
  | "organization_admin"
  | "region_admin"
  | "depot_admin"
  | "user";

export type CustomerTier = "super" | "stu" | "regular";

export type ModuleKey = "PIS" | "PAS" | "ITMS";

export type FeatureKey =
  | "PIS"
  | "PAS"
  | "ITMS"
  | "v1_routes"
  | "v2_routes"
  | "wifi_transfer"
  | "tts_studio"
  | "stop_simulator"
  | "premade_audios"
  | "font_configuration"
  | "excel_import"
  | "bus_kiosk"
  | "pas_announcement_distances"
  | "itms_live_telemetry"
  | "dashboard"
  | "route_assignments"
  | "wifi_ota_update";

export type AccessScope = "global" | "org" | "region" | "depot" | "own" | "none";

export type ModuleMatchMode = "any" | "all";

export type PermissionKey =
  | "dashboard.view"
  | "organizations.view"
  | "organizations.manage"
  | "organizations.switch"
  | "regular_customers.view"
  | "regular_customers.manage"
  | "regions.view"
  | "regions.manage"
  | "depots.view"
  | "depots.manage"
  | "buses.view"
  | "buses.manage"
  | "wifi_device.view"
  | "wifi_device.manage"
  | "users.view"
  | "users.manage"
  | "stops.view"
  | "stops.manage"
  | "stops.audio"
  | "premade_audios.view"
  | "premade_audios.manage"
  | "stage_audios.view"
  | "stage_audios.manage"
  | "routes.view"
  | "routes.manage"
  | "routes.v1"
  | "routes.v2"
  | "routes.wifi_transfer"
  | "route_assignments.view"
  | "route_assignments.manage"
  | "regular_routes.view"
  | "regular_routes.manage"
  | "route_configuration.view"
  | "roles.view"
  | "roles.manage"
  | "fonts.manage"
  | "settings.view"
  | "utility.view"
  | "bus_kiosk.view";

export interface RolePermissionEntry {
  enabled: boolean;
  scope: AccessScope;
}

export interface AccessPermissionRow {
  key: PermissionKey | string;
  category: string;
  label: string;
  required_modules: string[];
  module_match_mode: ModuleMatchMode;
  required_features: string[];
  description?: string | null;
}

export interface RolePermissionRow {
  id: string;
  role_id: string;
  permission_key: PermissionKey | string;
  enabled: boolean;
  scope: AccessScope;
  updated_at?: string;
}

export interface FeatureFlagRow {
  key: FeatureKey | string;
  parent_module: string | null;
  default_for_org: boolean;
  default_for_regular: boolean;
  description?: string | null;
  config?: Record<string, any> | null;
}

export interface OrgFeatureRow {
  organization_id: string;
  feature_key: FeatureKey | string;
  enabled: boolean;
  config?: Record<string, any>;
  updated_at?: string;
}

export interface UserFeatureRow {
  user_id: string;
  feature_key: FeatureKey | string;
  enabled: boolean;
  updated_at?: string;
}

export interface AccessProfile {
  user_record_id: string;
  role_id: string | null;
  role_name: string | null;
  role_display_name?: string | null;
  customer_tier: CustomerTier;
  default_route: string;
  hierarchy_rank: number;
  permissions: Record<string, RolePermissionEntry>;
  org_features: Record<string, boolean>;
  effective_features: Record<string, boolean>;
  feature_configs?: Record<string, any>;
}

export interface PermissionDefinition {
  key: PermissionKey;
  category:
    | "overview"
    | "organization"
    | "regular_customer"
    | "region"
    | "depot"
    | "bus"
    | "user"
    | "stop"
    | "audio"
    | "route"
    | "system";
  label: string;
  requiredModules: ModuleKey[];
  moduleMatchMode: ModuleMatchMode;
  requiredFeatures: FeatureKey[];
  description: string;
  /** Built-in fallback role matrix used before Supabase RPC tables are migrated */
  defaultRoles: Partial<Record<CanonicalRoleName, AccessScope>>;
}

export interface FeatureDefinition {
  key: FeatureKey;
  label: string;
  parentModule: ModuleKey | null;
  defaultForOrg: boolean;
  defaultForRegular: boolean;
  description: string;
}

export type NavGroupKey =
  | "overview"
  | "routes"
  | "pas"
  | "fleet"
  | "administration"
  | "system";

export interface NavRegistryItem {
  id: string;
  group: NavGroupKey;
  title: string;
  path: string;
  fullPath: string;
  permission: PermissionKey;
  showInSidebar: boolean;
  description: string;
}

export interface RouteRegistryItem {
  path: string;
  title: string;
  description: string;
  permission: PermissionKey;
  extraPermissions?: PermissionKey[];
  isEditor?: boolean;
  version?: "v1" | "v2";
  isDepotScoped?: boolean;
}
