import { useState, useMemo } from "react";
import { useOrganizations } from "@/features/organizations";
import { useAccess } from "@/core/access/useAccess";
import { PERMISSIONS } from "@/core/access/registry";
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { SearchInput } from "@/components/common/SearchInput";
import {
  Building2,
  Check,
  ChevronsUpDown,
  Plus,
} from "lucide-react";
import { useNavigate } from "react-router-dom";
import { notify } from "@/core/notifications/notificationService";
import type { IOrganization } from "@/shared/types/organization";

export function GlobalOrgSelector() {
  const navigate = useNavigate();
  const { user, can, isRegularCustomer } = useAccess();
  const canSwitchOrgs = can(PERMISSIONS.ORGANIZATIONS_SWITCH);
  const { organizations, selectedOrganization, setSelectedOrganization, isLoading } =
    useOrganizations();

  const [searchTerm, setSearchTerm] = useState("");
  const hasFilter = searchTerm.trim().length > 0;

  const filteredOrgs = useMemo(() => {
    const term = searchTerm.trim().toLowerCase();
    if (!term) return organizations;
    return organizations.filter(
      (o) =>
        (o.name && o.name.toLowerCase().includes(term)) ||
        (o.code && o.code.toLowerCase().includes(term)) ||
        (o.email && o.email.toLowerCase().includes(term))
    );
  }, [organizations, searchTerm]);

  const handleSelectOrg = (org: IOrganization | null) => {
    setSelectedOrganization(org);
    setSearchTerm("");
    if (org) {
      notify.info(`Active tenant switched to "${org.name}"`);
    } else {
      notify.info("Organization filter cleared (All Organizations)");
    }
  };

  // Non-super users cannot switch tenants
  if (!canSwitchOrgs) {
    if (user?.organization) {
      return (
        <div className="flex items-center gap-2 px-2.5 py-1 rounded-lg border border-brand-border/70 bg-brand-subtle/60 text-xs shadow-2xs">
          <span className="flex size-5 items-center justify-center rounded-md bg-primary/15 text-primary">
            <Building2 className="size-3" />
          </span>
          <span className="font-semibold text-foreground max-w-[140px] truncate">
            {user.organization.name}
          </span>
          {isRegularCustomer && (
            <Badge variant="brand">Regular</Badge>
          )}
        </div>
      );
    }

    if (isRegularCustomer) {
      return (
        <div className="flex items-center gap-2 px-2.5 py-1 rounded-lg border border-brand-border/70 bg-brand-subtle/60 text-xs shadow-2xs">
          <span className="flex size-5 items-center justify-center rounded-md bg-primary/15 text-primary">
            <Building2 className="size-3" />
          </span>
          <span className="font-semibold text-foreground">Standalone Account</span>
          <Badge variant="brand">Regular</Badge>
        </div>
      );
    }

    return null;
  }

  return (
    <DropdownMenu onOpenChange={(open) => { if (!open) setSearchTerm(""); }}>
      <DropdownMenuTrigger
        render={
          <Button
            variant="outline"
            size="sm"
            className={
              selectedOrganization
                ? "h-8 gap-2 px-2.5 max-w-[170px] sm:max-w-[240px] justify-between border-brand-border bg-brand-subtle/50 text-foreground hover:bg-brand-subtle"
                : "h-8 gap-2 px-2.5 max-w-[170px] sm:max-w-[240px] justify-between"
            }
          />
        }
      >
        <div className="flex items-center gap-2 truncate">
          <div className="size-5 rounded-md bg-primary/15 text-primary flex items-center justify-center shrink-0">
            <Building2 className="size-3" />
          </div>
          <span className="truncate text-xs font-medium">
            {selectedOrganization ? selectedOrganization.name : "All Organizations"}
          </span>
        </div>
        <ChevronsUpDown className="size-3.5 shrink-0 text-muted-foreground opacity-70" />
      </DropdownMenuTrigger>

      <DropdownMenuContent align="end" className="w-[280px] p-1.5 space-y-1">
        <DropdownMenuGroup>
          <DropdownMenuLabel className="text-xs font-semibold px-2 py-1 flex items-center justify-between text-muted-foreground">
            <span>{hasFilter ? `Matching Organizations (${filteredOrgs.length})` : "Active Organization"}</span>
            {!hasFilter && selectedOrganization && (
              <Badge variant="brand">
                {selectedOrganization.code || "Active"}
              </Badge>
            )}
          </DropdownMenuLabel>
        </DropdownMenuGroup>

        {/* Search within organizations */}
        <div className="px-1.5 pb-1">
          <SearchInput
            value={searchTerm}
            onChange={setSearchTerm}
            onKeyDown={(e) => e.stopPropagation()}
            placeholder="Filter organizations..."
            containerClassName="h-8"
            className="text-xs"
            autoFocus={false}
          />
        </div>

        <DropdownMenuSeparator />

        {/* Option for 'All Organizations' (shown only when no search filter is active) */}
        {!hasFilter && (
          <DropdownMenuGroup>
            <DropdownMenuItem
              onClick={() => handleSelectOrg(null)}
              className="flex cursor-pointer items-center justify-between py-1.5 text-xs"
            >
              <div className="flex items-center gap-2">
                <div className="flex size-5 items-center justify-center rounded border border-dashed border-brand-border text-[10px] font-bold text-primary">
                  ALL
                </div>
                <span className="font-medium">All Organizations</span>
              </div>
              {!selectedOrganization && <Check className="size-3.5 text-primary" />}
            </DropdownMenuItem>
            <DropdownMenuSeparator />
          </DropdownMenuGroup>
        )}

        {/* Organizations List: displays ONLY matched organizations when filtering */}
        <div className="max-h-[220px] space-y-0.5 overflow-y-auto">
          {isLoading ? (
            <div className="py-4 text-center text-xs text-muted-foreground">
              Loading organizations...
            </div>
          ) : filteredOrgs.length === 0 ? (
            <div className="py-4 text-center text-xs text-muted-foreground">
              No matching organizations
            </div>
          ) : (
            <DropdownMenuGroup>
              {filteredOrgs.map((org) => {
                const isSelected = selectedOrganization?.id === org.id;
                return (
                  <DropdownMenuItem
                    key={org.id}
                    onClick={() => handleSelectOrg(org)}
                    className={`flex cursor-pointer items-center justify-between rounded-md py-1.5 text-xs ${
                      isSelected ? "bg-selection font-semibold text-selection-foreground" : ""
                    }`}
                  >
                    <div className="flex items-center gap-2 truncate pr-2">
                      <div
                        className={`flex size-5 shrink-0 items-center justify-center rounded text-xs font-semibold ${
                          org.customer_type === "regular"
                            ? "bg-secondary text-secondary-foreground"
                            : "bg-brand-subtle text-brand-subtle-foreground"
                        }`}
                      >
                        {org.name.slice(0, 2).toUpperCase()}
                      </div>
                      <div className="flex min-w-0 flex-col">
                        <span className="truncate">{org.name}</span>
                        {org.code && (
                          <span className="font-mono text-xs text-muted-foreground">
                            {org.code}
                          </span>
                        )}
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5">
                      <Badge variant={org.customer_type === "regular" ? "secondary" : "brand"} className="uppercase">
                        {org.customer_type === "regular" ? "Reg" : "STU"}
                      </Badge>
                      {isSelected && <Check className="size-3.5 text-primary" />}
                    </div>
                  </DropdownMenuItem>
                );
              })}
            </DropdownMenuGroup>
          )}
        </div>

        {canSwitchOrgs && !hasFilter && (
          <DropdownMenuGroup>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              onClick={() => navigate("/home/organizations")}
              className="flex cursor-pointer items-center gap-2 py-1.5 text-xs text-primary"
            >
              <Plus className="size-3.5" />
              <span>Manage & Add Organizations</span>
            </DropdownMenuItem>
          </DropdownMenuGroup>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export default GlobalOrgSelector;
