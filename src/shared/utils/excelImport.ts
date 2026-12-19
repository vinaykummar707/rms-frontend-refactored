import * as XLSX from "xlsx";
import { regionSchema } from "@/shared/schemas/region.schema";
import { depotSchema } from "@/shared/schemas/depot.schema";
import { stopSchema } from "@/shared/schemas/stop.schema";
import {
  busSchema,
  normalizeRegistrationNumber,
} from "@/shared/schemas/bus.schema";
import { AVAILABLE_LANGUAGES } from "@/config/constants/languages";
import {
  getDefaultSingleSimulation,
  getDefaultTwoSimulation,
  getDefaultThreeSimulation,
} from "@/config/constants/defaultRouteValues";
import {
  BOARD_KEYS,
  DEFAULT_SIMULATION_HEIGHTS,
  DEFAULT_SIMULATION_WIDTHS,
  SIMULATION_FORMATS,
  type BoardKey,
  type Simulation,
  type SimulationFormat,
  type SimulationHeight,
  type SimulationWidth,
  type IRouteStopRecord,
  type IRouteStageAudioRecord,
  type SingleSimulationTexts,
  type TwoSimulationTexts,
  type ThreeSimulationTexts,
} from "@/shared/types/routeConfigV2";
import { parseViaNames } from "@/shared/utils/simulationUtils";
import { fillMissingSlideBitmaps } from "@/features/bitmap/services/bitmapService";
import {
  generateRouteStageAudioRecords,
  generateRouteStopRecords,
  type RouteSimStopOption,
} from "@/features/routes/utils/routeAnnouncementTransliteration";
import {
  buildSuggestionsForLanguage,
  generateCombinations,
} from "@/components/common/AutoTextGenerator";
import type { IStageAudio } from "@/shared/types/stageAudio";

export type ImportEntityType =
  | "regions"
  | "depots"
  | "stops"
  | "buses"
  | "routes_v2";

export interface ExcelHeaderSpec {
  required: readonly string[];
  optional: readonly string[];
}

export const EXCEL_HEADER_SPECS: Record<ImportEntityType, ExcelHeaderSpec> = {
  regions: {
    required: ["name"],
    optional: [],
  },
  depots: {
    required: ["name", "region_name"],
    optional: [],
  },
  stops: {
    required: ["name"],
    optional: [
      "up_latitude",
      "up_longitude",
      "down_latitude",
      "down_longitude",
      "active",
    ],
  },
  buses: {
    required: ["registration_number"],
    optional: [
      "region_name",
      "depot_name",
      "wifi_ip",
      "camera_ips",
      "camera_labels",
      "camera_serial_numbers",
      "camera_makers",
      "camera_display_orders",
      "active",
    ],
  },
  routes_v2: {
    required: ["route_number", "source", "destination"],
    optional: [
      "via",
      "is_split_route",
      "route_number_1",
      "route_number_2",
      "separation",
      "return",
      "format",
      "board_height",
      "board_width",
      "front_format",
      "front_height",
      "front_width",
      "rear_format",
      "rear_height",
      "rear_width",
      "side_format",
      "side_height",
      "side_width",
      "side_b_format",
      "side_b_height",
      "side_b_width",
      "internal_format",
      "internal_height",
      "internal_width",
      "languages",
    ],
  },
};

export interface ExcelValidatedRow<TPayload> {
  rowNumber: number;
  raw: Record<string, string>;
  payload: TPayload | null;
  errors: string[];
}

export interface ExcelValidationResult<TPayload> {
  headers: string[];
  headerErrors: string[];
  rows: ExcelValidatedRow<TPayload>[];
  validPayloads: TPayload[];
  hasErrors: boolean;
}

export interface BatchBusImportItem {
  organization_id: string;
  region_id: string;
  depot_id: string;
  registration_number: string;
  wifi_ip: string | null;
  active: boolean;
  cameras: Array<{
    camera_ip: string;
    label?: string | null;
    serial_number?: string | null;
    maker?: string | null;
    display_order: number;
  }>;
}

/**
 * Reads an Excel (.xlsx / .xls) or CSV File into headers + raw row records.
 */
export async function readExcelFile(file: File): Promise<{
  headers: string[];
  rows: Record<string, unknown>[];
}> {
  const buffer = await file.arrayBuffer();
  const workbook = XLSX.read(buffer, { type: "array" });
  const firstSheetName = workbook.SheetNames[0];
  if (!firstSheetName) {
    throw new Error("The uploaded workbook has no sheets.");
  }
  const sheet = workbook.Sheets[firstSheetName];
  const matrix = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
    header: 1,
    defval: "",
    blankrows: false,
  });

  if (matrix.length === 0) {
    return { headers: [], rows: [] };
  }

  const rawHeaders = (matrix[0] || []).map((cell) => String(cell ?? "").trim());
  // Trim trailing empty columns
  while (rawHeaders.length > 0 && rawHeaders[rawHeaders.length - 1] === "") {
    rawHeaders.pop();
  }

  const rows: Record<string, unknown>[] = [];
  for (let i = 1; i < matrix.length; i++) {
    const rowArr = matrix[i] || [];
    const hasAnyValue = rawHeaders.some(
      (_, colIdx) => String(rowArr[colIdx] ?? "").trim() !== ""
    );
    if (!hasAnyValue) continue;

    const record: Record<string, unknown> = {};
    rawHeaders.forEach((header, colIdx) => {
      if (header) {
        record[header] = rowArr[colIdx] ?? "";
      }
    });
    rows.push(record);
  }

  return { headers: rawHeaders, rows };
}

/**
 * Strictly validates Excel column headers (exact case-sensitive match, no duplicates, no unknown columns).
 */
export function validateExcelHeaders(
  headers: string[],
  spec: ExcelHeaderSpec
): string[] {
  const errors: string[] = [];
  if (headers.length === 0) {
    errors.push("No column headers found in row 1 of the spreadsheet.");
    return errors;
  }

  const allowed = new Set([...spec.required, ...spec.optional]);
  const allowedLowerMap = new Map<string, string>();
  allowed.forEach((h) => allowedLowerMap.set(h.toLowerCase(), h));

  const seen = new Set<string>();
  for (const header of headers) {
    if (!header) {
      errors.push("Empty column header found in row 1.");
      continue;
    }
    if (seen.has(header)) {
      errors.push(`Duplicate column header "${header}".`);
      continue;
    }
    seen.add(header);

    if (!allowed.has(header)) {
      const expected = allowedLowerMap.get(header.toLowerCase());
      if (expected) {
        errors.push(
          `Column "${header}" has invalid casing. Expected exact header "${expected}".`
        );
      } else {
        errors.push(
          `Unexpected column "${header}". Allowed headers: ${Array.from(allowed).join(", ")}.`
        );
      }
    }
  }

  for (const req of spec.required) {
    if (!seen.has(req)) {
      const caseMismatch = headers.find(
        (h) => h.toLowerCase() === req.toLowerCase() && h !== req
      );
      if (!caseMismatch) {
        errors.push(`Missing required column "${req}".`);
      }
    }
  }

  return errors;
}

function toCellString(val: unknown): string {
  if (val === null || val === undefined) return "";
  return String(val).trim();
}

function parseStrictBoolean(
  val: unknown,
  defaultValue: boolean
): { value: boolean; error?: string } {
  const str = toCellString(val);
  if (!str) return { value: defaultValue };
  if (str === "true" || str === "TRUE" || str === "1") return { value: true };
  if (str === "false" || str === "FALSE" || str === "0") return { value: false };
  return {
    value: defaultValue,
    error: `Invalid boolean "${str}" for active (expected true or false).`,
  };
}

function parseCoordinate(
  val: unknown,
  field: string,
  min: number,
  max: number
): { value: string | null; error?: string } {
  const str = toCellString(val);
  if (!str) return { value: null };
  const num = Number(str);
  if (!Number.isFinite(num) || num < min || num > max) {
    return {
      value: null,
      error: `${field} must be a valid number between ${min} and ${max}.`,
    };
  }
  return { value: str };
}

export function validateRegionImportRows(params: {
  headers: string[];
  rawRows: Record<string, unknown>[];
  organizationId: string;
  existingNames?: string[];
}): ExcelValidationResult<{ name: string; organization_id: string }> {
  const headerErrors = validateExcelHeaders(
    params.headers,
    EXCEL_HEADER_SPECS.regions
  );
  if (headerErrors.length === 0 && params.rawRows.length === 0) {
    headerErrors.push("Spreadsheet contains no data rows to import.");
  }

  const existingSet = new Set(
    (params.existingNames || []).map((n) => n.trim().toLowerCase())
  );
  const seenInFile = new Set<string>();
  const rows: ExcelValidatedRow<{ name: string; organization_id: string }>[] = [];
  const validPayloads: { name: string; organization_id: string }[] = [];

  params.rawRows.forEach((rawRow, idx) => {
    const rowNumber = idx + 2;
    const name = toCellString(rawRow.name);
    const errors: string[] = [];

    const parsed = regionSchema.safeParse({
      name,
      organization_id: params.organizationId,
    });
    if (!parsed.success) {
      parsed.error.issues.forEach((issue) => errors.push(issue.message));
    }

    const norm = name.toLowerCase();
    if (norm) {
      if (existingSet.has(norm)) {
        errors.push(`Region "${name}" already exists in this organization.`);
      } else if (seenInFile.has(norm)) {
        errors.push(`Duplicate region "${name}" in spreadsheet.`);
      } else {
        seenInFile.add(norm);
      }
    }

    const payload =
      errors.length === 0 && parsed.success ? parsed.data : null;
    if (payload) validPayloads.push(payload);

    rows.push({
      rowNumber,
      raw: { name },
      payload,
      errors,
    });
  });

  return {
    headers: params.headers,
    headerErrors,
    rows,
    validPayloads,
    hasErrors: headerErrors.length > 0 || rows.some((r) => r.errors.length > 0),
  };
}

export function validateDepotImportRows(params: {
  headers: string[];
  rawRows: Record<string, unknown>[];
  organizationId: string;
  regions: Array<{ id: string; name: string }>;
  existingDepots?: Array<{ name: string; region_id: string }>;
}): ExcelValidationResult<{
  name: string;
  region_id: string;
  organization_id: string;
}> {
  const headerErrors = validateExcelHeaders(
    params.headers,
    EXCEL_HEADER_SPECS.depots
  );
  if (headerErrors.length === 0 && params.rawRows.length === 0) {
    headerErrors.push("Spreadsheet contains no data rows to import.");
  }

  const exactRegionMap = new Map(params.regions.map((r) => [r.name, r.id]));
  const lowerRegionMap = new Map(
    params.regions.map((r) => [r.name.toLowerCase(), r.name])
  );
  const existingSet = new Set(
    (params.existingDepots || []).map(
      (d) => `${d.region_id}:${d.name.trim().toLowerCase()}`
    )
  );
  const seenInFile = new Set<string>();
  const rows: ExcelValidatedRow<{
    name: string;
    region_id: string;
    organization_id: string;
  }>[] = [];
  const validPayloads: {
    name: string;
    region_id: string;
    organization_id: string;
  }[] = [];

  params.rawRows.forEach((rawRow, idx) => {
    const rowNumber = idx + 2;
    const name = toCellString(rawRow.name);
    const regionName = toCellString(rawRow.region_name);
    const errors: string[] = [];

    let regionId = exactRegionMap.get(regionName) || "";
    if (!regionName) {
      errors.push("region_name is required.");
    } else if (!regionId) {
      const matchedName = lowerRegionMap.get(regionName.toLowerCase());
      if (matchedName) {
        errors.push(
          `region_name "${regionName}" must match exact case "${matchedName}".`
        );
      } else {
        errors.push(`Region "${regionName}" not found in this organization.`);
      }
      regionId = "";
    }

    const parsed = depotSchema.safeParse({
      name,
      region_id: regionId,
      organization_id: params.organizationId,
    });
    if (!parsed.success) {
      parsed.error.issues.forEach((issue) => {
        if (issue.path[0] === "region_id" && errors.length > 0) return;
        errors.push(issue.message);
      });
    }

    if (regionId && name) {
      const key = `${regionId}:${name.toLowerCase()}`;
      if (existingSet.has(key)) {
        errors.push(`Depot "${name}" already exists in region "${regionName}".`);
      } else if (seenInFile.has(key)) {
        errors.push(`Duplicate depot "${name}" for region "${regionName}" in spreadsheet.`);
      } else {
        seenInFile.add(key);
      }
    }

    const payload =
      errors.length === 0 && parsed.success ? parsed.data : null;
    if (payload) validPayloads.push(payload);

    rows.push({
      rowNumber,
      raw: { name, region_name: regionName },
      payload,
      errors,
    });
  });

  return {
    headers: params.headers,
    headerErrors,
    rows,
    validPayloads,
    hasErrors: headerErrors.length > 0 || rows.some((r) => r.errors.length > 0),
  };
}

export function validateStopImportRows(params: {
  headers: string[];
  rawRows: Record<string, unknown>[];
  organizationId: string | null;
  depotId: string | null;
  createdBy?: string | null;
  existingStopNames?: string[];
}): ExcelValidationResult<{
  name: string;
  depot_id: string | null;
  organization_id: string | null;
  created_by?: string | null;
  up_latitude: string | null;
  up_longitude: string | null;
  down_latitude: string | null;
  down_longitude: string | null;
  active: boolean;
}> {
  const headerErrors = validateExcelHeaders(
    params.headers,
    EXCEL_HEADER_SPECS.stops
  );
  if (headerErrors.length === 0 && params.rawRows.length === 0) {
    headerErrors.push("Spreadsheet contains no data rows to import.");
  }

  const existingSet = new Set(
    (params.existingStopNames || []).map((n) => n.trim().toLowerCase())
  );
  const seenInFile = new Set<string>();

  type StopPayload = {
    name: string;
    depot_id: string | null;
    organization_id: string | null;
    created_by?: string | null;
    up_latitude: string | null;
    up_longitude: string | null;
    down_latitude: string | null;
    down_longitude: string | null;
    active: boolean;
  };

  const rows: ExcelValidatedRow<StopPayload>[] = [];
  const validPayloads: StopPayload[] = [];

  params.rawRows.forEach((rawRow, idx) => {
    const rowNumber = idx + 2;
    const name = toCellString(rawRow.name);
    const errors: string[] = [];

    const upLat = parseCoordinate(rawRow.up_latitude, "up_latitude", -90, 90);
    const upLng = parseCoordinate(rawRow.up_longitude, "up_longitude", -180, 180);
    const downLat = parseCoordinate(rawRow.down_latitude, "down_latitude", -90, 90);
    const downLng = parseCoordinate(rawRow.down_longitude, "down_longitude", -180, 180);
    const activeRes = parseStrictBoolean(rawRow.active, true);

    [upLat.error, upLng.error, downLat.error, downLng.error, activeRes.error].forEach(
      (err) => {
        if (err) errors.push(err);
      }
    );

    const parsed = stopSchema.safeParse({
      name,
      depot_id: params.depotId,
      organization_id: params.organizationId,
      created_by: params.createdBy ?? null,
      up_latitude: upLat.value,
      up_longitude: upLng.value,
      down_latitude: downLat.value,
      down_longitude: downLng.value,
      active: activeRes.value,
    });
    if (!parsed.success) {
      parsed.error.issues.forEach((issue) => errors.push(issue.message));
    }

    const norm = name.toLowerCase();
    if (norm) {
      if (existingSet.has(norm)) {
        errors.push(`Stop "${name}" already exists in this depot.`);
      } else if (seenInFile.has(norm)) {
        errors.push(`Duplicate stop "${name}" in spreadsheet.`);
      } else {
        seenInFile.add(norm);
      }
    }

    const payload: StopPayload | null =
      errors.length === 0 && parsed.success
        ? {
            name: parsed.data.name,
            depot_id: parsed.data.depot_id ?? null,
            organization_id: parsed.data.organization_id ?? null,
            ...(params.createdBy ? { created_by: params.createdBy } : {}),
            up_latitude: parsed.data.up_latitude ?? null,
            up_longitude: parsed.data.up_longitude ?? null,
            down_latitude: parsed.data.down_latitude ?? null,
            down_longitude: parsed.data.down_longitude ?? null,
            active: parsed.data.active,
          }
        : null;

    if (payload) validPayloads.push(payload);

    rows.push({
      rowNumber,
      raw: {
        name,
        up_latitude: toCellString(rawRow.up_latitude),
        up_longitude: toCellString(rawRow.up_longitude),
        down_latitude: toCellString(rawRow.down_latitude),
        down_longitude: toCellString(rawRow.down_longitude),
        active: String(activeRes.value),
      },
      payload,
      errors,
    });
  });

  return {
    headers: params.headers,
    headerErrors,
    rows,
    validPayloads,
    hasErrors: headerErrors.length > 0 || rows.some((r) => r.errors.length > 0),
  };
}

export function validateBusImportRows(params: {
  headers: string[];
  rawRows: Record<string, unknown>[];
  organizationId: string;
  defaultRegionId: string;
  defaultDepotId: string;
  regions: Array<{ id: string; name: string }>;
  depots: Array<{ id: string; name: string; region_id: string }>;
  existingRegistrationNumbers?: string[];
}): ExcelValidationResult<BatchBusImportItem> {
  const headerErrors = validateExcelHeaders(
    params.headers,
    EXCEL_HEADER_SPECS.buses
  );
  if (headerErrors.length === 0 && params.rawRows.length === 0) {
    headerErrors.push("Spreadsheet contains no data rows to import.");
  }

  const exactRegionMap = new Map(params.regions.map((r) => [r.name, r.id]));
  const lowerRegionMap = new Map(
    params.regions.map((r) => [r.name.toLowerCase(), r.name])
  );
  const existingSet = new Set(
    (params.existingRegistrationNumbers || []).map((reg) =>
      normalizeRegistrationNumber(reg)
    )
  );
  const seenInFile = new Set<string>();
  const rows: ExcelValidatedRow<BatchBusImportItem>[] = [];
  const validPayloads: BatchBusImportItem[] = [];

  params.rawRows.forEach((rawRow, idx) => {
    const rowNumber = idx + 2;
    const rawReg = toCellString(rawRow.registration_number);
    const regNum = normalizeRegistrationNumber(rawReg);
    const regionName = toCellString(rawRow.region_name);
    const depotName = toCellString(rawRow.depot_name);
    const wifiIp = toCellString(rawRow.wifi_ip);
    const cameraIpsRaw = toCellString(rawRow.camera_ips);
    const cameraLabelsRaw = toCellString(rawRow.camera_labels);
    const cameraSerialsRaw = toCellString(rawRow.camera_serial_numbers);
    const cameraMakersRaw = toCellString(rawRow.camera_makers);
    const cameraOrdersRaw = toCellString(rawRow.camera_display_orders);
    const errors: string[] = [];

    let regionId = params.defaultRegionId;
    if (regionName) {
      const matched = exactRegionMap.get(regionName);
      if (!matched) {
        const lowerMatch = lowerRegionMap.get(regionName.toLowerCase());
        errors.push(
          lowerMatch
            ? `region_name "${regionName}" must match exact case "${lowerMatch}".`
            : `Region "${regionName}" not found in this organization.`
        );
        regionId = "";
      } else {
        regionId = matched;
      }
    }

    let depotId = params.defaultDepotId;
    if (depotName) {
      const regionDepots = params.depots.filter(
        (d) => !regionId || d.region_id === regionId
      );
      const exactDepot = regionDepots.find((d) => d.name === depotName);
      if (!exactDepot) {
        const caseMismatch = regionDepots.find(
          (d) => d.name.toLowerCase() === depotName.toLowerCase()
        );
        errors.push(
          caseMismatch
            ? `depot_name "${depotName}" must match exact case "${caseMismatch.name}".`
            : `Depot "${depotName}" not found under the selected region.`
        );
        depotId = "";
      } else {
        depotId = exactDepot.id;
      }
    }

    const activeRes = parseStrictBoolean(rawRow.active, true);
    if (activeRes.error) errors.push(activeRes.error);

    const splitList = (raw: string) =>
      raw ? raw.split(",").map((item) => item.trim()) : [];

    const cameraIps = splitList(cameraIpsRaw).filter(Boolean);
    const cameraLabels = splitList(cameraLabelsRaw);
    const cameraSerials = splitList(cameraSerialsRaw);
    const cameraMakers = splitList(cameraMakersRaw);
    const cameraOrders = splitList(cameraOrdersRaw);

    if (
      cameraIps.length === 0 &&
      (cameraLabelsRaw || cameraSerialsRaw || cameraMakersRaw || cameraOrdersRaw)
    ) {
      errors.push("camera_ips is required when camera metadata columns are provided.");
    }

    if (cameraLabels.length > cameraIps.length) {
      errors.push("camera_labels count cannot exceed camera_ips count.");
    }
    if (cameraSerials.length > cameraIps.length) {
      errors.push("camera_serial_numbers count cannot exceed camera_ips count.");
    }
    if (cameraMakers.length > cameraIps.length) {
      errors.push("camera_makers count cannot exceed camera_ips count.");
    }
    if (cameraOrders.length > cameraIps.length) {
      errors.push("camera_display_orders count cannot exceed camera_ips count.");
    }

    const cameras = cameraIps.map((camera_ip, camIdx) => {
      const rawOrder = cameraOrders[camIdx];
      let displayOrder = camIdx;
      if (rawOrder !== undefined && rawOrder !== "") {
        const parsedOrder = Number(rawOrder);
        if (!Number.isInteger(parsedOrder) || parsedOrder < 0) {
          errors.push(
            `camera_display_orders entry "${rawOrder}" must be a non-negative integer.`
          );
        } else {
          displayOrder = parsedOrder;
        }
      }
      return {
        camera_ip,
        label: cameraLabels[camIdx] || null,
        serial_number: cameraSerials[camIdx] || null,
        maker: cameraMakers[camIdx] || null,
        display_order: displayOrder,
      };
    });

    const parsed = busSchema.safeParse({
      organization_id: params.organizationId,
      region_id: regionId,
      depot_id: depotId,
      registration_number: regNum,
      wifi_ip: wifiIp || null,
      active: activeRes.value,
      cameras,
    });
    if (!parsed.success) {
      parsed.error.issues.forEach((issue) => {
        if (
          (issue.path[0] === "region_id" || issue.path[0] === "depot_id") &&
          errors.length > 0
        ) {
          return;
        }
        errors.push(issue.message);
      });
    }

    if (regNum) {
      if (existingSet.has(regNum)) {
        errors.push(`Bus "${regNum}" is already registered in this organization.`);
      } else if (seenInFile.has(regNum)) {
        errors.push(`Duplicate registration_number "${regNum}" in spreadsheet.`);
      } else {
        seenInFile.add(regNum);
      }
    }

    const payload: BatchBusImportItem | null =
      errors.length === 0 && parsed.success && regionId && depotId
        ? {
            organization_id: parsed.data.organization_id || params.organizationId,
            region_id: parsed.data.region_id || regionId,
            depot_id: parsed.data.depot_id || depotId,
            registration_number: normalizeRegistrationNumber(
              parsed.data.registration_number
            ),
            wifi_ip: parsed.data.wifi_ip || null,
            active: parsed.data.active,
            cameras: parsed.data.cameras.map((cam, camIdx) => ({
              camera_ip: cam.camera_ip.trim(),
              label: cam.label || null,
              serial_number: cam.serial_number || null,
              maker: cam.maker || null,
              display_order: cam.display_order ?? camIdx,
            })),
          }
        : null;

    if (payload) validPayloads.push(payload);

    rows.push({
      rowNumber,
      raw: {
        registration_number: regNum || rawReg,
        region_name: regionName || "Selected",
        depot_name: depotName || "Selected",
        wifi_ip: wifiIp,
        camera_ips: cameraIpsRaw,
        camera_labels: cameraLabelsRaw,
        camera_serial_numbers: cameraSerialsRaw,
        camera_makers: cameraMakersRaw,
        camera_display_orders: cameraOrdersRaw,
        active: String(activeRes.value),
      },
      payload,
      errors,
    });
  });

  return {
    headers: params.headers,
    headerErrors,
    rows,
    validPayloads,
    hasErrors: headerErrors.length > 0 || rows.some((r) => r.errors.length > 0),
  };
}

export function downloadExcelTemplate(
  entity: ImportEntityType,
  sampleRows: Record<string, unknown>[]
): void {
  const worksheet = XLSX.utils.json_to_sheet(sampleRows);
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, entity);
  XLSX.writeFile(workbook, `${entity}_import_template.xlsx`);
}

export type { BoardKey };

export interface BoardLayoutSpec {
  format: SimulationFormat;
  height: SimulationHeight;
  width: SimulationWidth;
}

export interface ValidatedV2RouteInput {
  route_number: string;
  source: string;
  destination: string;
  via: string;
  is_split_route: boolean;
  route_number_1: string;
  route_number_2: string;
  separation: string;
  return: boolean;
  format: SimulationFormat;
  board_height: SimulationHeight;
  board_width: SimulationWidth;
  boards: Record<BoardKey, BoardLayoutSpec>;
  languages: string[];
}

export function validateV2RouteImportRows(params: {
  headers: string[];
  rawRows: Record<string, unknown>[];
  existingRoutes?: Array<{ route_number: string; return?: boolean | null }>;
}): ExcelValidationResult<ValidatedV2RouteInput> {
  const headerErrors = validateExcelHeaders(
    params.headers,
    EXCEL_HEADER_SPECS.routes_v2
  );
  if (headerErrors.length === 0 && params.rawRows.length === 0) {
    headerErrors.push("Spreadsheet contains no data rows to import.");
  }

  const validLangCodes = new Set(
    AVAILABLE_LANGUAGES.map((l) => l.code.toLowerCase())
  );
  const existingSet = new Set(
    (params.existingRoutes || []).map(
      (r) =>
        `${(r.route_number || "").trim().toLowerCase()}:${r.return ? "return" : "outbound"}`
    )
  );
  const seenInFile = new Set<string>();
  const rows: ExcelValidatedRow<ValidatedV2RouteInput>[] = [];
  const validPayloads: ValidatedV2RouteInput[] = [];

  params.rawRows.forEach((rawRow, idx) => {
    const rowNumber = idx + 2;
    const routeNumber = toCellString(rawRow.route_number);
    const source = toCellString(rawRow.source);
    const destination = toCellString(rawRow.destination);
    const via = toCellString(rawRow.via);
    const routeNumber1 = toCellString(rawRow.route_number_1);
    const routeNumber2 = toCellString(rawRow.route_number_2);
    const separation = toCellString(rawRow.separation) || "-";
    const formatRaw = toCellString(rawRow.format) || "two";
    const heightRaw = toCellString(rawRow.board_height);
    const widthRaw = toCellString(rawRow.board_width);
    const langsRaw = toCellString(rawRow.languages) || "en";
    const errors: string[] = [];

    const splitRes = parseStrictBoolean(rawRow.is_split_route, false);
    if (splitRes.error) errors.push(splitRes.error.replace("active", "is_split_route"));

    const returnRes = parseStrictBoolean(rawRow.return, false);
    if (returnRes.error) errors.push(returnRes.error.replace("active", "return"));

    if (!routeNumber) errors.push("route_number is required.");
    if (!source) errors.push("source is required.");
    if (!destination) errors.push("destination is required.");

    if (splitRes.value && (!routeNumber1 || !routeNumber2)) {
      errors.push(
        "route_number_1 and route_number_2 are required when is_split_route is true."
      );
    }

    if (!SIMULATION_FORMATS.includes(formatRaw as SimulationFormat)) {
      errors.push(
        `Invalid format "${formatRaw}" (expected: ${SIMULATION_FORMATS.join(", ")}).`
      );
    }

    const boardHeight = heightRaw ? Number(heightRaw) : 16;
    if (
      !DEFAULT_SIMULATION_HEIGHTS.includes(boardHeight as SimulationHeight)
    ) {
      errors.push(
        `Invalid board_height "${heightRaw}" (expected: ${DEFAULT_SIMULATION_HEIGHTS.join(" or ")}).`
      );
    }

    const boardWidth = widthRaw ? Number(widthRaw) : 160;
    if (!DEFAULT_SIMULATION_WIDTHS.includes(boardWidth as SimulationWidth)) {
      errors.push(
        `Invalid board_width "${widthRaw}" (expected: ${DEFAULT_SIMULATION_WIDTHS.join(", ")}).`
      );
    }

    const boards = {} as Record<BoardKey, BoardLayoutSpec>;
    for (const bk of BOARD_KEYS) {
      const bFmtRaw = toCellString(rawRow[`${bk}_format`]) || formatRaw;
      const bHeightRaw = toCellString(rawRow[`${bk}_height`]);
      const bWidthRaw = toCellString(rawRow[`${bk}_width`]);

      if (!SIMULATION_FORMATS.includes(bFmtRaw as SimulationFormat)) {
        errors.push(
          `Invalid ${bk}_format "${bFmtRaw}" (expected: ${SIMULATION_FORMATS.join(", ")}).`
        );
      }

      const bHeight = bHeightRaw ? Number(bHeightRaw) : boardHeight;
      if (!DEFAULT_SIMULATION_HEIGHTS.includes(bHeight as SimulationHeight)) {
        errors.push(
          `Invalid ${bk}_height "${bHeightRaw}" (expected: ${DEFAULT_SIMULATION_HEIGHTS.join(" or ")}).`
        );
      }

      const bWidth = bWidthRaw ? Number(bWidthRaw) : boardWidth;
      if (!DEFAULT_SIMULATION_WIDTHS.includes(bWidth as SimulationWidth)) {
        errors.push(
          `Invalid ${bk}_width "${bWidthRaw}" (expected: ${DEFAULT_SIMULATION_WIDTHS.join(", ")}).`
        );
      }

      boards[bk] = {
        format: bFmtRaw as SimulationFormat,
        height: bHeight as SimulationHeight,
        width: bWidth as SimulationWidth,
      };
    }

    const languages = langsRaw
      .split(",")
      .map((l) => l.trim().toLowerCase())
      .filter(Boolean);
    if (languages.length === 0) {
      errors.push("At least one valid language code is required.");
    } else {
      const invalidLangs = languages.filter((l) => !validLangCodes.has(l));
      if (invalidLangs.length > 0) {
        errors.push(`Unsupported language code(s): ${invalidLangs.join(", ")}.`);
      }
    }

    if (routeNumber) {
      const dupKey = `${routeNumber.toLowerCase()}:${returnRes.value ? "return" : "outbound"}`;
      if (existingSet.has(dupKey)) {
        errors.push(
          `A ${returnRes.value ? "return" : "outbound"} route "${routeNumber}" already exists in this depot.`
        );
      } else if (seenInFile.has(dupKey)) {
        errors.push(
          `Duplicate ${returnRes.value ? "return" : "outbound"} route "${routeNumber}" in spreadsheet.`
        );
      } else {
        seenInFile.add(dupKey);
      }
    }

    const payload: ValidatedV2RouteInput | null =
      errors.length === 0
        ? {
            route_number: routeNumber,
            source,
            destination,
            via,
            is_split_route: splitRes.value,
            route_number_1: splitRes.value ? routeNumber1 : "",
            route_number_2: splitRes.value ? routeNumber2 : "",
            separation,
            return: returnRes.value,
            format: formatRaw as SimulationFormat,
            board_height: boardHeight as SimulationHeight,
            board_width: boardWidth as SimulationWidth,
            boards,
            languages: Array.from(new Set(languages)),
          }
        : null;

    if (payload) validPayloads.push(payload);

    rows.push({
      rowNumber,
      raw: {
        route_number: routeNumber,
        source,
        destination,
        via,
        is_split_route: String(splitRes.value),
        return: String(returnRes.value),
        format: formatRaw,
        board_height: String(boardHeight),
        board_width: String(boardWidth),
        languages: languages.join(", "),
      },
      payload,
      errors,
    });
  });

  return {
    headers: params.headers,
    headerErrors,
    rows,
    validPayloads,
    hasErrors: headerErrors.length > 0 || rows.some((r) => r.errors.length > 0),
  };
}

export interface ResolvedBoardTexts {
  singleText: string;
  twoText: string;
  threeUpperText: string;
  threeLowerText: string;
}

export async function resolveBoardTextsForLanguage(
  item: ValidatedV2RouteInput,
  lang: string,
  transliterate?: (word: string, langCode: string) => Promise<string[]>
): Promise<ResolvedBoardTexts> {
  const sep = item.separation || "-";
  const primaryNumber = item.is_split_route
    ? item.route_number_1 && item.route_number_2
      ? `${item.route_number_1}/${item.route_number_2}`
      : item.route_number_1 || item.route_number_2
    : item.route_number;
  const viaLabel = item.via
    ? /^via\b/i.test(item.via)
      ? item.via
      : `VIA ${item.via}`
    : "";

  const baseCombos = generateCombinations(item, false);
  const srcDestText =
    baseCombos.find((c) => c.category === "Source ⇄ Destination")?.value ||
    `${item.source} ${sep} ${item.destination}`;
  const singleEnglish = viaLabel
    ? `${primaryNumber} ${sep} ${item.source} ${sep} ${item.destination} ${viaLabel}`
    : baseCombos.find((c) => c.category === "Combined Format")?.value ||
      `${primaryNumber} ${sep} ${item.source} ${sep} ${item.destination}`;
  const twoEnglish = viaLabel ? `${srcDestText} ${viaLabel}` : srcDestText;
  const threeUpperEnglish = srcDestText;
  const threeLowerEnglish = viaLabel || item.destination;

  const targetCombos = [
    { value: singleEnglish, category: "Combined Format" },
    { value: twoEnglish, category: "Source ⇄ Destination" },
    { value: threeUpperEnglish, category: "Source ⇄ Destination" },
    { value: threeLowerEnglish, category: viaLabel ? "Via" : "Route + Destination" },
  ];

  const translated = await buildSuggestionsForLanguage(
    targetCombos,
    item,
    lang,
    transliterate
  );

  return {
    singleText: translated[0]?.value || singleEnglish,
    twoText: translated[1]?.value || twoEnglish,
    threeUpperText: translated[2]?.value || threeUpperEnglish,
    threeLowerText: translated[3]?.value || threeLowerEnglish,
  };
}

function buildBoardSlideForLanguage(
  item: ValidatedV2RouteInput,
  boardSpec: BoardLayoutSpec,
  lang: string,
  texts: ResolvedBoardTexts
): Simulation {
  const halfHeight = Math.floor(boardSpec.height / 2);
  let slide: Simulation;

  if (boardSpec.format === "single") {
    slide = getDefaultSingleSimulation(texts.singleText, "route");
    const t = slide.texts as SingleSimulationTexts;
    t.text.language = lang;
    t.text.fontHeight = boardSpec.height;
  } else if (boardSpec.format === "three") {
    slide = getDefaultThreeSimulation(
      item.route_number,
      texts.threeUpperText,
      texts.threeLowerText,
      "route",
      item.route_number_1,
      item.route_number_2,
      item.is_split_route
    );
    const t = slide.texts as ThreeSimulationTexts;
    t.upperHalfText.language = lang;
    t.upperHalfText.fontHeight = halfHeight;
    t.lowerHalfText.language = lang;
    t.lowerHalfText.fontHeight = halfHeight;
    if (t.sideText) {
      t.sideText.language = lang;
      t.sideText.fontHeight = boardSpec.height;
    }
    if (t.routeNumber1) {
      t.routeNumber1.language = lang;
      t.routeNumber1.fontHeight = halfHeight;
    }
    if (t.routeNumber2) {
      t.routeNumber2.language = lang;
      t.routeNumber2.fontHeight = halfHeight;
    }
  } else {
    slide = getDefaultTwoSimulation(
      item.route_number,
      texts.twoText,
      "route",
      item.route_number_1,
      item.route_number_2,
      item.is_split_route
    );
    const t = slide.texts as TwoSimulationTexts;
    t.text.language = lang;
    t.text.fontHeight = boardSpec.height;
    if (t.sideText) {
      t.sideText.language = lang;
      t.sideText.fontHeight = boardSpec.height;
    }
    if (t.routeNumber1) {
      t.routeNumber1.language = lang;
      t.routeNumber1.fontHeight = halfHeight;
    }
    if (t.routeNumber2) {
      t.routeNumber2.language = lang;
      t.routeNumber2.fontHeight = halfHeight;
    }
  }

  slide.height = boardSpec.height;
  slide.width = boardSpec.width;
  return slide;
}

export async function buildV2RoutesBatchPayloads(params: {
  items: ValidatedV2RouteInput[];
  organizationId: string;
  depotId: string;
  createdBy: string;
  canUsePAS: boolean;
  includeStageAudiosColumn: boolean;
  includeSideBColumn?: boolean;
  depotStops?: Array<{
    id?: string;
    name?: string;
    name_kn?: string;
    stop_audios?: unknown;
    up_latitude?: number | string | null;
    up_longitude?: number | string | null;
    latitude?: number | string | null;
    longitude?: number | string | null;
  }>;
  stageAudios?: IStageAudio[];
  getFontFamily: (language: string, zoneKey: string, fontHeight?: number) => string;
}): Promise<{
  payloads: Record<string, unknown>[];
  failedBitmaps: number;
}> {
  const depotStops = params.depotStops || [];
  const stageAudios = params.stageAudios || [];
  let failedBitmaps = 0;
  const payloads: Record<string, unknown>[] = [];

  for (const item of params.items) {
    const localizedTexts: Array<{ lang: string; texts: ResolvedBoardTexts }> = [];
    for (const lang of item.languages) {
      const texts = await resolveBoardTextsForLanguage(item, lang);
      localizedTexts.push({ lang, texts });
    }

    const boardResults = await Promise.all(
      BOARD_KEYS.map(async (bk) => {
        const slidesForBoard = localizedTexts.map(({ lang, texts }) =>
          buildBoardSlideForLanguage(item, item.boards[bk], lang, texts)
        );
        const res = await fillMissingSlideBitmaps(slidesForBoard, {
          isSplitRoute: item.is_split_route,
          getFontFamily: params.getFontFamily,
        });
        return { board: bk, ...res };
      })
    );

    const slidesByBoard = {} as Record<BoardKey, Simulation[]>;
    for (const res of boardResults) {
      slidesByBoard[res.board] = res.slides;
      failedBitmaps += res.failed;
    }

    let stopsPayload: IRouteStopRecord[] = [];
    let stageAudiosPayload: IRouteStageAudioRecord[] = [];

    if (params.canUsePAS) {
      const viaNames = parseViaNames(item.via);
      const stopNames = [item.source, ...viaNames, item.destination].filter(Boolean);
      const routeStops: RouteSimStopOption[] = stopNames.map((name, idx) => {
        const matched = depotStops.find(
          (s) => s.name && s.name.toLowerCase().trim() === name.toLowerCase().trim()
        );
        return {
          id: matched?.id || `import-stop-${idx + 1}`,
          name: matched?.name || name,
          name_kn: matched?.name_kn,
          stop_audios: matched?.stop_audios,
          latitude: matched?.up_latitude ?? matched?.latitude,
          longitude: matched?.up_longitude ?? matched?.longitude,
        };
      });

      if (routeStops.length > 0) {
        try {
          stopsPayload = await generateRouteStopRecords({
            stops: routeStops,
            languages: item.languages,
            depotStops,
            getFontFamily: params.getFontFamily,
            fontHeight: item.boards.internal.height,
          });
        } catch (err) {
          console.warn("[excelImport] Failed generating stop records:", err);
        }
      }

      try {
        stageAudiosPayload = await generateRouteStageAudioRecords({
          languages: item.languages,
          stageAudios,
          getFontFamily: params.getFontFamily,
          fontHeight: item.boards.internal.height,
        });
      } catch (err) {
        console.warn("[excelImport] Failed generating stage audio records:", err);
      }
    }

    const rowPayload: Record<string, unknown> = {
      route_number: item.route_number,
      source: item.source,
      destination: item.destination,
      via: item.via,
      is_split_route: item.is_split_route,
      route_number_1: item.route_number_1,
      route_number_2: item.route_number_2,
      separation: item.separation,
      return: item.return,
      version: "2.0",
      organization_id: params.organizationId,
      depot_id: params.depotId,
      created_by: params.createdBy,
      front: slidesByBoard.front,
      rear: slidesByBoard.rear,
      side: slidesByBoard.side,
      ...(params.includeSideBColumn !== false ? { side_b: slidesByBoard.side_b } : {}),
      internal: slidesByBoard.internal,
      stops: stopsPayload,
    };

    if (params.includeStageAudiosColumn) {
      rowPayload.stage_audios = stageAudiosPayload;
    }

    payloads.push(rowPayload);
  }

  return { payloads, failedBitmaps };
}
