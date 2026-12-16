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
