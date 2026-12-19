export type StreamProtocol = "hls" | "mjpeg" | "webrtc" | "iframe";
export type StreamStatus = "online" | "offline" | "unknown";

export interface IBusCamera {
  id: string;
  bus_id: string;
  camera_ip: string;
  label?: string | null;
  serial_number?: string | null;
  maker?: string | null;
  display_order: number;
  stream_url?: string | null;
  stream_protocol?: StreamProtocol;
  stream_status?: StreamStatus;
  created_at?: string;
  updated_at?: string;
}

export interface IBusCameraInput {
  id?: string;
  camera_ip: string;
  label?: string | null;
  serial_number?: string | null;
  maker?: string | null;
  display_order?: number;
  stream_url?: string | null;
  stream_protocol?: StreamProtocol;
  stream_status?: StreamStatus;
}

export interface IBus {
  id: string;
  organization_id: string | null;
  region_id: string | null;
  depot_id: string | null;
  registration_number: string;
  wifi_ip?: string | null;
  device_id?: string | null;
  active: boolean;
  created_by?: string | null;
  created_at: string;
  updated_at?: string;
}

export interface IBusWithCameras extends IBus {
  bus_cameras?: IBusCamera[] | null;
}

export interface IBusCreate {
  organization_id: string | null;
  region_id: string | null;
  depot_id: string | null;
  registration_number: string;
  wifi_ip?: string | null;
  device_id?: string | null;
  active?: boolean;
  created_by?: string | null;
}

export type IBusUpdate = Partial<
  Pick<
    IBus,
    "organization_id" | "region_id" | "depot_id" | "registration_number" | "wifi_ip" | "device_id" | "active"
  >
>;

export interface IBusTelemetryPacket {
  id: string;
  bus_id: string;
  organization_id: string | null;
  region_id: string | null;
  depot_id: string | null;
  packet_seq?: number | null;
  recorded_at: string;
  received_at: string;
  latitude?: number | null;
  longitude?: number | null;
  speed_kmh?: number | null;
  heading_deg?: number | null;
  satellites?: number | null;
  ignition_on?: boolean | null;
  engine_rpm?: number | null;
  coolant_temp_c?: number | null;
  fuel_level_pct?: number | null;
  battery_voltage?: number | null;
  odometer_km?: number | null;
  door_open?: boolean | null;
  dtc_codes?: string[];
  can_payload?: Record<string, unknown>;
  raw_packet?: string | null;
}

export interface IBusTelemetryLatest {
  bus_id: string;
  organization_id: string | null;
  region_id: string | null;
  depot_id: string | null;
  last_packet_id?: string | null;
  packet_seq?: number | null;
  recorded_at: string;
  received_at: string;
  latitude?: number | null;
  longitude?: number | null;
  speed_kmh?: number | null;
  heading_deg?: number | null;
  satellites?: number | null;
  ignition_on?: boolean | null;
  engine_rpm?: number | null;
  coolant_temp_c?: number | null;
  fuel_level_pct?: number | null;
  battery_voltage?: number | null;
  odometer_km?: number | null;
  door_open?: boolean | null;
  dtc_codes?: string[];
  can_payload?: Record<string, unknown>;
}

export type BusAlertSeverity = "critical" | "warning" | "info";

export type BusAlertType =
  | "overspeed"
  | "door_open_moving"
  | "overheating"
  | "low_battery"
  | "high_battery"
  | "dtc_fault"
  | "harsh_braking"
  | "fuel_drop";

export interface IBusTelemetryAlert {
  id: string;
  bus_id: string;
  organization_id: string | null;
  region_id: string | null;
  depot_id: string | null;
  packet_id?: string | null;
  alert_type: BusAlertType;
  severity: BusAlertSeverity;
  title: string;
  description?: string | null;
  metric_value?: number | null;
  threshold_value?: number | null;
  latitude?: number | null;
  longitude?: number | null;
  recorded_at: string;
  acknowledged_at?: string | null;
  acknowledged_by?: string | null;
  resolved_at?: string | null;
  created_at: string;
}

export interface IBusDailySummary {
  bus_id: string;
  summary_date: string;
  organization_id: string | null;
  region_id: string | null;
  depot_id: string | null;
  packet_count: number;
  min_odometer_km?: number | null;
  max_odometer_km?: number | null;
  distance_km: number;
  driving_packets: number;
  idle_packets: number;
  max_speed_kmh?: number | null;
  avg_speed_kmh?: number | null;
  max_rpm?: number | null;
  max_coolant_c?: number | null;
  min_battery_v?: number | null;
  fuel_start_pct?: number | null;
  fuel_end_pct?: number | null;
  overspeed_count: number;
  door_moving_count: number;
  dtc_event_count: number;
  updated_at: string;
}
