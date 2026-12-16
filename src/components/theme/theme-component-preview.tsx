import { useState } from "react";
import { CheckCircle2, Eye, Info, Pencil, Sparkles, Trash2, TriangleAlert } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button, IconButton } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

const PREVIEW_DEPOTS = [
  { label: "Central Transit Hub", value: "central" },
  { label: "North Division Depot", value: "north" },
  { label: "Airport Express Bay", value: "airport" },
];

/**
 * Interactive sandbox using actual shared shadcn/ui components so theme changes
 * can be evaluated live without triggering application side effects.
 */
export function ThemeComponentPreview() {
  const [previewInput, setPreviewInput] = useState("BMTC Express 500-D");
  const [previewDepot, setPreviewDepot] = useState("central");
  const [previewChecked, setPreviewChecked] = useState(true);
  const [previewSwitch, setPreviewSwitch] = useState(true);
  const [previewRadio, setPreviewRadio] = useState("v2");
  const [previewTab, setPreviewTab] = useState("controls");

  return (
    <div className="space-y-4 rounded-xl border border-border bg-surface-sunken/70 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold text-foreground">
            Live Theme Component Preview
          </h3>
          <p className="text-xs text-muted-foreground">
            Interactive preview rendered using the actual shared shadcn/ui component primitives.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <Badge variant="default">Primary</Badge>
          <Badge variant="brand">Brand</Badge>
          <Badge variant="success">Active</Badge>
          <Badge variant="warning">Pending</Badge>
          <Badge variant="info">Telemetry</Badge>
          <Badge variant="destructive">Alert</Badge>
          <Badge variant="outline">Outline</Badge>
        </div>
      </div>

      {/* Buttons, Icon Buttons & Select Variants Showcase */}
      <div className="space-y-2.5 rounded-lg border border-border/80 bg-card p-3">
        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" variant="primary" size="sm">
            <Sparkles data-icon="inline-start" />
            Primary
          </Button>
          <Button type="button" variant="secondary" size="sm">
            Secondary
          </Button>
          <Button type="button" variant="neutral" size="sm">
            Neutral
          </Button>
          <Button type="button" variant="destructive" size="sm">
            Destructive
          </Button>
          <div className="mx-1 h-4 w-px bg-border" aria-hidden="true" />
          <IconButton type="button" variant="primary" size="icon-sm" aria-label="Preview primary icon button">
            <Eye />
          </IconButton>
          <IconButton type="button" variant="secondary" size="icon-sm" aria-label="Preview secondary icon button">
            <Pencil />
          </IconButton>
          <IconButton type="button" variant="neutral" size="icon-sm" aria-label="Preview neutral icon button">
            <Info />
          </IconButton>
          <IconButton type="button" variant="destructive" size="icon-sm" aria-label="Preview destructive icon button">
            <Trash2 />
          </IconButton>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {(["primary", "secondary", "neutral"] as const).map((variant) => (
            <Select
              key={variant}
              value={previewDepot}
              onValueChange={(val) => val && setPreviewDepot(val)}
              items={PREVIEW_DEPOTS}
            >
              <SelectTrigger variant={variant} size="sm" className="w-[155px] capitalize">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectGroup>
                  {PREVIEW_DEPOTS.map((d) => (
                    <SelectItem key={d.value} value={d.value}>
                      {d.label}
                    </SelectItem>
                  ))}
                </SelectGroup>
              </SelectContent>
            </Select>
          ))}
        </div>
      </div>

      <Tabs value={previewTab} onValueChange={setPreviewTab}>
        <TabsList>
          <TabsTrigger value="controls">Forms &amp; Controls</TabsTrigger>
          <TabsTrigger value="feedback">Cards &amp; Alerts</TabsTrigger>
          <TabsTrigger value="table">Table &amp; Loading</TabsTrigger>
        </TabsList>

        <TabsContent value="controls" className="pt-2">
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm">Input &amp; Selection Controls</CardTitle>
                <CardDescription className="text-xs">
                  Preview focus rings, borders, and control heights
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                <div className="space-y-1.5">
                  <Label htmlFor="preview-route-input" className="text-xs">
                    Sample Input
                  </Label>
                  <Input
                    id="preview-route-input"
                    value={previewInput}
                    onChange={(e) => setPreviewInput(e.target.value)}
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="preview-depot-select" className="text-xs">
                    Sample Select
                  </Label>
                  <Select
                    value={previewDepot}
                    onValueChange={(val) => val && setPreviewDepot(val)}
                    items={PREVIEW_DEPOTS}
                  >
                    <SelectTrigger id="preview-depot-select" className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectGroup>
                        {PREVIEW_DEPOTS.map((d) => (
                          <SelectItem key={d.value} value={d.value}>
                            {d.label}
                          </SelectItem>
                        ))}
                      </SelectGroup>
                    </SelectContent>
                  </Select>
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm">Toggles, Choices &amp; Progress</CardTitle>
                <CardDescription className="text-xs">
                  Checkboxes, switches, radio choices, and progress bar
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3.5">
                <div className="flex items-center justify-between gap-3">
                  <label
                    htmlFor="preview-checkbox"
                    className="flex cursor-pointer items-center gap-2 text-xs font-medium text-foreground"
                  >
                    <Checkbox
                      id="preview-checkbox"
                      checked={previewChecked}
                      onCheckedChange={(c) => setPreviewChecked(Boolean(c))}
                    />
                    <span>Enable live PIS sync</span>
                  </label>

                  <label
                    htmlFor="preview-switch"
                    className="flex cursor-pointer items-center gap-2 text-xs font-medium text-foreground"
                  >
                    <span>Auto Audio</span>
                    <Switch
                      id="preview-switch"
                      size="sm"
                      checked={previewSwitch}
                      onCheckedChange={setPreviewSwitch}
                    />
                  </label>
                </div>

                <RadioGroup
                  value={previewRadio}
                  onValueChange={setPreviewRadio}
                  className="grid grid-cols-2 gap-2"
                >
                  <label
                    htmlFor="preview-radio-v1"
                    className="flex cursor-pointer items-center gap-2 rounded-lg border border-border bg-surface-sunken/50 px-2.5 py-2 text-xs font-medium"
                  >
                    <RadioGroupItem id="preview-radio-v1" value="v1" />
                    <span>V1 Classic</span>
                  </label>
                  <label
                    htmlFor="preview-radio-v2"
                    className="flex cursor-pointer items-center gap-2 rounded-lg border border-brand-border/70 bg-brand-subtle/50 px-2.5 py-2 text-xs font-medium"
                  >
                    <RadioGroupItem id="preview-radio-v2" value="v2" />
                    <span>V2 Matrix</span>
                  </label>
                </RadioGroup>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs text-muted-foreground">
                    <span>Sync Readiness</span>
                    <span className="font-mono font-semibold text-foreground tabular-nums">
                      68%
                    </span>
                  </div>
                  <Progress value={68} />
                </div>
              </CardContent>
            </Card>
          </div>
        </TabsContent>

        <TabsContent value="feedback" className="pt-2">
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            <Card variant="tinted">
              <CardHeader className="pb-2">
                <CardTitle className="text-sm">Tinted Brand Surface</CardTitle>
                <CardDescription className="text-xs">
                  Used for highlighted summaries and featured panels
                </CardDescription>
              </CardHeader>
              <CardContent className="flex items-baseline justify-between gap-2">
                <span className="text-2xl font-bold tracking-tight text-foreground tabular-nums">
                  98.4%
                </span>
                <Badge variant="brand">Operational</Badge>
              </CardContent>
            </Card>

            <div className="space-y-2">
              <Alert variant="brand">
                <Info />
                <AlertTitle>Theme Synchronized</AlertTitle>
                <AlertDescription>
                  Semantic tokens apply uniformly across all surfaces.
                </AlertDescription>
              </Alert>
              <Alert variant="success">
                <CheckCircle2 />
                <AlertTitle>Contrast Verified</AlertTitle>
                <AlertDescription>
                  Accessible foreground pairings remain active.
                </AlertDescription>
              </Alert>
              <Alert variant="warning">
                <TriangleAlert />
                <AlertTitle>Preview Environment</AlertTitle>
                <AlertDescription>
                  Controls shown here do not modify live records.
                </AlertDescription>
              </Alert>
            </div>
          </div>
        </TabsContent>

        <TabsContent value="table" className="pt-2">
          <div className="space-y-3">
            <div className="overflow-hidden rounded-xl border border-border bg-card shadow-surface">
              <Table>
                <TableHeader>
                  <TableRow className="hover:bg-transparent">
                    <TableHead>Route</TableHead>
                    <TableHead>Corridor</TableHead>
                    <TableHead>Status</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  <TableRow data-state="selected">
                    <TableCell className="font-mono text-xs font-semibold">
                      335-E
                    </TableCell>
                    <TableCell className="text-xs">
                      Kempegowda BS ⇄ Kadugodi
                    </TableCell>
                    <TableCell>
                      <Badge variant="success">Active</Badge>
                    </TableCell>
                  </TableRow>
                  <TableRow>
                    <TableCell className="font-mono text-xs font-semibold">
                      KIA-9
                    </TableCell>
                    <TableCell className="text-xs">
                      Majestic ⇄ Intl Airport
                    </TableCell>
                    <TableCell>
                      <Badge variant="brand">V2 Synced</Badge>
                    </TableCell>
                  </TableRow>
                </TableBody>
              </Table>
            </div>

            <div className="flex items-center gap-3 rounded-lg border border-border bg-card p-3">
              <Skeleton className="size-8 rounded-lg" />
              <div className="flex-1 space-y-1.5">
                <Skeleton className="h-3 w-1/3" />
                <Skeleton className="h-3 w-2/3" />
              </div>
              <Skeleton className="h-6 w-16 rounded-full" />
            </div>
          </div>
        </TabsContent>
      </Tabs>
    </div>
  );
}
