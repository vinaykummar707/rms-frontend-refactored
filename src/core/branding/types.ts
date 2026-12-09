export type BrandingOwner =
  | { organizationId: string; userId?: never }
  | { userId: string; organizationId?: never };

export interface AgencyBranding {
  id?: string;
  organization_id: string | null;
  user_id: string | null;
  agency_mode_enabled: boolean;
  display_name: string | null;
  logo_url: string | null;
  primary_color: string | null;
  custom_domain: string | null;
  created_at?: string;
  updated_at?: string;
}

export type AgencyBrandingInput = Pick<
  AgencyBranding,
  | "agency_mode_enabled"
  | "display_name"
  | "logo_url"
  | "primary_color"
  | "custom_domain"
>;

export type AgencyBrandIdentity = Pick<
  AgencyBranding,
  "agency_mode_enabled" | "display_name" | "logo_url" | "primary_color"
>;
