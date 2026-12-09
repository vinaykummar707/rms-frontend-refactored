import { supabase } from "@/integrations/supabase/client";
import type {
  AgencyBrandIdentity,
  AgencyBranding,
  AgencyBrandingInput,
  BrandingOwner,
} from "./types";

export async function fetchAgencyBranding(
  owner: BrandingOwner
): Promise<AgencyBranding | null> {
  let query = supabase.from("agency_branding").select("*");
  query = "organizationId" in owner
    ? query.eq("organization_id", owner.organizationId)
    : query.eq("user_id", owner.userId);

  const { data, error } = await query.maybeSingle();
  if (error) throw error;
  return data as AgencyBranding | null;
}

export async function saveAgencyBranding(
  owner: BrandingOwner,
  input: AgencyBrandingInput
): Promise<void> {
  const logoUrl = input.logo_url?.trim() || null;
  if (logoUrl) {
    let parsed: URL;
    try {
      parsed = new URL(logoUrl);
    } catch {
      throw new Error("Logo URL must be a valid HTTP or HTTPS URL.");
    }
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
      throw new Error("Logo URL must use HTTP or HTTPS.");
    }
  }

  const primaryColor = input.primary_color?.trim() || null;
  if (primaryColor && !/^#(?:[\da-f]{3}|[\da-f]{6})$/i.test(primaryColor)) {
    throw new Error("Primary color must be a 3 or 6 digit hex color.");
  }

  const customDomain = input.custom_domain?.trim().toLowerCase() || null;
  if (customDomain && !/^[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?$/.test(customDomain)) {
    throw new Error("Enter a hostname only, such as portal.agency.example.");
  }

  const payload = {
    organization_id:
      "organizationId" in owner ? owner.organizationId : null,
    user_id: "userId" in owner ? owner.userId : null,
    ...input,
    display_name: input.display_name?.trim() || null,
    logo_url: logoUrl,
    primary_color: primaryColor,
    custom_domain: customDomain,
  };
  const conflictTarget = "organizationId" in owner ? "organization_id" : "user_id";
  const { error } = await supabase
    .from("agency_branding")
    .upsert(payload, { onConflict: conflictTarget });
  if (error) throw error;
}

export async function fetchPublicAgencyBranding(
  hostname: string
): Promise<AgencyBrandIdentity | null> {
  const { data, error } = await supabase.rpc("resolve_agency_branding", {
    p_hostname: hostname,
  });
  if (error) throw error;
  const row = Array.isArray(data) ? data[0] : data;
  if (!row) return null;
  return {
    agency_mode_enabled: true,
    display_name: row.display_name ?? null,
    logo_url: row.logo_url ?? null,
    primary_color: row.primary_color ?? null,
  };
}
