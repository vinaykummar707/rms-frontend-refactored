export interface IBusCamera {
  id: string;
  bus_id: string;
  camera_ip: string;
  label?: string | null;
  serial_number?: string | null;
  maker?: string | null;
  display_order: number;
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
}

export interface IBus {
  id: string;
  organization_id: string;
  region_id: string;
  depot_id: string;
  registration_number: string;
  wifi_ip?: string | null;
  active: boolean;
  created_by?: string | null;
  created_at: string;
  updated_at?: string;
}

export interface IBusWithCameras extends IBus {
  bus_cameras?: IBusCamera[] | null;
}

export interface IBusCreate {
  organization_id: string;
  region_id: string;
  depot_id: string;
  registration_number: string;
  wifi_ip?: string | null;
  active?: boolean;
  created_by?: string | null;
}

export type IBusUpdate = Partial<
  Pick<
    IBus,
    "organization_id" | "region_id" | "depot_id" | "registration_number" | "wifi_ip" | "active"
  >
>;
