import { supabase } from "@/integrations/supabase/client";

const countActive = async (
  table: string,
  column: string,
  values: string[]
): Promise<number> => {
  if (values.length === 0) return 0;
  const { count, error } = await supabase
    .from(table)
    .select("id", { count: "exact", head: true })
    .in(column, values);

  if (error) {
    console.warn(`Failed to count ${table} for delete warning:`, error);
    return 0;
  }
  return count ?? 0;
};

const pluralizeImpactLabel = (n: number, label: string): string => {
  if (n === 1) return `${n} ${label}`;
  if (label === "bus") return `${n} buses`;
  return `${n} ${label}s`;
};

const confirmWithImpact = (item: string, counts: [number, string][]): boolean => {
  const summary = counts
    .filter(([n]) => n > 0)
    .map(([n, label]) => pluralizeImpactLabel(n, label))
    .join(", ");

  return confirm(
    summary
      ? `Deleting this ${item} may also delete its associated routes and data (${summary}). This action cannot be undone.\n\nDo you want to continue?`
      : `Are you sure you want to delete this ${item}? This action cannot be undone.`
  );
};

export async function getRegionDeleteImpactMessage(regionId: string): Promise<string> {
  const { data } = await supabase
    .from("depots")
    .select("id")
    .eq("region_id", regionId);
  const depotIds = (data ?? []).map((d: { id: string }) => d.id);
  const [routes, stops, buses, users] = await Promise.all([
    countActive("routes", "depot_id", depotIds),
    countActive("stops", "depot_id", depotIds),
    countActive("buses", "depot_id", depotIds),
    countActive("users", "region_id", [regionId]),
  ]);
  const counts: [number, string][] = [
    [depotIds.length, "depot"],
    [routes, "route"],
    [stops, "stop"],
    [buses, "bus"],
    [users, "user"],
  ];
  const summary = counts
    .filter(([n]) => n > 0)
    .map(([n, label]) => pluralizeImpactLabel(n, label))
    .join(", ");
  return summary
    ? `Deleting this region will also affect its associated ${summary}. This action cannot be undone.`
    : `Are you sure you want to delete this region? This action cannot be undone.`;
}

export async function getDepotDeleteImpactMessage(depotId: string): Promise<string> {
  const [routes, stops, buses, users] = await Promise.all([
    countActive("routes", "depot_id", [depotId]),
    countActive("stops", "depot_id", [depotId]),
    countActive("buses", "depot_id", [depotId]),
    countActive("users", "depot_id", [depotId]),
  ]);
  const counts: [number, string][] = [
    [routes, "route"],
    [stops, "stop"],
    [buses, "bus"],
    [users, "user"],
  ];
  const summary = counts
    .filter(([n]) => n > 0)
    .map(([n, label]) => pluralizeImpactLabel(n, label))
    .join(", ");
  return summary
    ? `Deleting this depot will also affect its associated ${summary}. This action cannot be undone.`
    : `Are you sure you want to delete this depot? This action cannot be undone.`;
}

export async function confirmRegionDelete(regionId: string): Promise<boolean> {
  const { data } = await supabase
    .from("depots")
    .select("id")
    .eq("region_id", regionId);
  const depotIds = (data ?? []).map((d: { id: string }) => d.id);
  const [routes, stops, buses, users] = await Promise.all([
    countActive("routes", "depot_id", depotIds),
    countActive("stops", "depot_id", depotIds),
    countActive("buses", "depot_id", depotIds),
    countActive("users", "region_id", [regionId]),
  ]);
  return confirmWithImpact("region", [
    [depotIds.length, "depot"],
    [routes, "route"],
    [stops, "stop"],
    [buses, "bus"],
    [users, "user"],
  ]);
}

export async function confirmDepotDelete(depotId: string): Promise<boolean> {
  const [routes, stops, buses, users] = await Promise.all([
    countActive("routes", "depot_id", [depotId]),
    countActive("stops", "depot_id", [depotId]),
    countActive("buses", "depot_id", [depotId]),
    countActive("users", "depot_id", [depotId]),
  ]);
  return confirmWithImpact("depot", [
    [routes, "route"],
    [stops, "stop"],
    [buses, "bus"],
    [users, "user"],
  ]);
}

export async function confirmUserDelete(authUserId?: string | null): Promise<boolean> {
  const routes = authUserId ? await countActive("routes", "created_by", [authUserId]) : 0;
  return confirmWithImpact("user", [[routes, "route"]]);
}

export async function getUserDeleteImpactMessage(authUserId?: string | null): Promise<string> {
  const routes = authUserId ? await countActive("routes", "created_by", [authUserId]) : 0;
  return routes > 0
    ? `This user has created ${routes} route${routes === 1 ? "" : "s"}. Deleting this user will affect their created routes. This action cannot be undone.`
    : `This action cannot be undone. All permissions for this user account will be permanently revoked.`;
}

