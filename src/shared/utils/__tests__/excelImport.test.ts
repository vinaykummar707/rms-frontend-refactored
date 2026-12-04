import { describe, expect, it } from "vitest";
import {
  EXCEL_HEADER_SPECS,
  validateBusImportRows,
  validateDepotImportRows,
  validateExcelHeaders,
  validateRegionImportRows,
  validateStopImportRows,
} from "../excelImport";

describe("Excel Import Strict Header & Payload Validation", () => {
  it("enforces exact case-sensitive column headers and rejects unknown/duplicate columns", () => {
    expect(validateExcelHeaders(["name"], EXCEL_HEADER_SPECS.regions)).toEqual([]);

    const caseMismatch = validateExcelHeaders(["Name"], EXCEL_HEADER_SPECS.regions);
    expect(caseMismatch[0]).toContain('Expected exact header "name"');

    const unknownCol = validateExcelHeaders(
      ["name", "extra_col"],
      EXCEL_HEADER_SPECS.regions
    );
    expect(unknownCol[0]).toContain('Unexpected column "extra_col"');

    const missingCol = validateExcelHeaders(
      ["name"],
      EXCEL_HEADER_SPECS.depots
    );
    expect(missingCol[0]).toContain('Missing required column "region_name"');

    const duplicateCol = validateExcelHeaders(
      ["name", "name"],
      EXCEL_HEADER_SPECS.regions
    );
    expect(duplicateCol[0]).toContain('Duplicate column header "name"');
  });

  it("validates regions against schema, existing records, and in-file duplicates", () => {
    const res = validateRegionImportRows({
      headers: ["name"],
      rawRows: [
        { name: "Bangalore Central" },
        { name: "Existing Region" },
        { name: "bangalore central" },
        { name: "A" },
      ],
      organizationId: "org-1",
      existingNames: ["Existing Region"],
    });

    expect(res.hasErrors).toBe(true);
    expect(res.rows[0].errors).toEqual([]);
    expect(res.rows[0].payload).toEqual({
      name: "Bangalore Central",
      organization_id: "org-1",
    });
    expect(res.rows[1].errors[0]).toContain("already exists");
    expect(res.rows[2].errors[0]).toContain("Duplicate region");
    expect(res.rows[3].errors[0]).toContain("between 2 and 50");
  });

  it("validates depots with exact case-sensitive region_name matching", () => {
    const res = validateDepotImportRows({
      headers: ["name", "region_name"],
      rawRows: [
        { name: "Depot 28", region_name: "Central" },
        { name: "Depot 29", region_name: "central" },
        { name: "Depot 30", region_name: "Unknown" },
      ],
      organizationId: "org-1",
      regions: [{ id: "reg-1", name: "Central" }],
      existingDepots: [],
    });

    expect(res.hasErrors).toBe(true);
    expect(res.rows[0].errors).toEqual([]);
    expect(res.rows[0].payload).toEqual({
      name: "Depot 28",
      region_id: "reg-1",
      organization_id: "org-1",
    });
    expect(res.rows[1].errors[0]).toContain('must match exact case "Central"');
    expect(res.rows[2].errors[0]).toContain("not found");
  });

  it("validates stops coordinates, active flag, and optional fields without requiring audio", () => {
    const res = validateStopImportRows({
      headers: ["name", "up_latitude", "up_longitude", "active"],
      rawRows: [
        {
          name: "Majestic",
          up_latitude: "12.9767",
          up_longitude: "77.5713",
          active: "true",
        },
        {
          name: "Bad Lat",
          up_latitude: "120",
          up_longitude: "77.5",
          active: "maybe",
        },
      ],
      organizationId: "org-1",
      depotId: "dep-1",
    });

    expect(res.hasErrors).toBe(true);
    expect(res.rows[0].errors).toEqual([]);
    expect(res.rows[0].payload).toEqual({
      name: "Majestic",
      depot_id: "dep-1",
      organization_id: "org-1",
      up_latitude: "12.9767",
      up_longitude: "77.5713",
      down_latitude: null,
      down_longitude: null,
      active: true,
    });
    expect(res.rows[1].errors.length).toBe(2);
  });

  it("validates buses registration normalization, IPv4 wifi_ip, and all camera parameters", () => {
    const res = validateBusImportRows({
      headers: [
        "registration_number",
        "wifi_ip",
        "camera_ips",
        "camera_labels",
        "camera_serial_numbers",
        "camera_makers",
        "camera_display_orders",
      ],
      rawRows: [
        {
          registration_number: "ka01f1234",
          wifi_ip: "192.168.4.1",
          camera_ips: "192.168.1.10, 192.168.1.11",
          camera_labels: "Front, Rear",
          camera_serial_numbers: "SN1, SN2",
          camera_makers: "Hikvision, Dahua",
          camera_display_orders: "1, 2",
        },
        {
          registration_number: "KA01F9999",
          wifi_ip: "999.1.1.1",
          camera_ips: "192.168.1.10, 192.168.1.10",
          camera_labels: "Front, Rear",
          camera_serial_numbers: "SN1",
          camera_makers: "Hikvision",
          camera_display_orders: "-1, 0",
        },
      ],
      organizationId: "org-1",
      defaultRegionId: "reg-1",
      defaultDepotId: "dep-1",
      regions: [{ id: "reg-1", name: "Central" }],
      depots: [{ id: "dep-1", name: "Depot 1", region_id: "reg-1" }],
    });

    expect(res.hasErrors).toBe(true);
    expect(res.rows[0].errors).toEqual([]);
    expect(res.rows[0].payload?.registration_number).toBe("KA01F1234");
    expect(res.rows[0].payload?.cameras).toEqual([
      {
        camera_ip: "192.168.1.10",
        label: "Front",
        serial_number: "SN1",
        maker: "Hikvision",
        display_order: 1,
      },
      {
        camera_ip: "192.168.1.11",
        label: "Rear",
        serial_number: "SN2",
        maker: "Dahua",
        display_order: 2,
      },
    ]);
    expect(res.rows[1].errors.length).toBeGreaterThanOrEqual(3);
  });
});
