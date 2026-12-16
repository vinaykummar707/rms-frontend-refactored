import { Download, ChevronDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

export interface RouteExportButtonProps {
  selectedCount: number;
  isExporting: boolean;
  canUsePAS: boolean;
  pasManualStop: "0" | "1" | "2";
  onPasManualStopChange: (value: "0" | "1" | "2") => void;
  onExport: (requestedFormat: "pis" | "pas") => void;
}

/**
 * Renders either a direct Export button (PIS-only accounts) or a format selector menu
 * supporting both PIS (V1/V2) and PAS package (V2) exports.
 */
export function RouteExportButton({
  selectedCount,
  isExporting,
  canUsePAS,
  pasManualStop,
  onPasManualStopChange,
  onExport,
}: RouteExportButtonProps) {
  if (!canUsePAS) {
    return (
      <Button
        variant="secondary"
        size="sm"
        onClick={() => onExport("pis")}
        disabled={isExporting}
      >
        {isExporting ? (
          <Spinner data-icon="inline-start" />
        ) : (
          <Download data-icon="inline-start" />
        )}
        <span className="tabular-nums">Export ({selectedCount})</span>
      </Button>
    );
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button variant="secondary" size="sm" disabled={isExporting}>
            {isExporting ? (
              <Spinner data-icon="inline-start" />
            ) : (
              <Download data-icon="inline-start" />
            )}
            <span className="tabular-nums">Export ({selectedCount})</span>
            <ChevronDown data-icon="inline-end" className="size-3.5" />
          </Button>
        }
      />
      <DropdownMenuContent align="end" className="w-56">
        <DropdownMenuLabel>Export Format</DropdownMenuLabel>
        <DropdownMenuItem onClick={() => onExport("pis")}>
          PIS Export (V1 / V2)
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => onExport("pas")}>
          PAS Package Export (V2)
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">
          PAS Manual Stop
        </DropdownMenuLabel>
        <DropdownMenuRadioGroup
          value={pasManualStop}
          onValueChange={(v) => onPasManualStopChange(v as "0" | "1" | "2")}
        >
          <DropdownMenuRadioItem value="1">
            On GPS loss (Default)
          </DropdownMenuRadioItem>
          <DropdownMenuRadioItem value="2">Always allowed</DropdownMenuRadioItem>
          <DropdownMenuRadioItem value="0">Off</DropdownMenuRadioItem>
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export default RouteExportButton;
