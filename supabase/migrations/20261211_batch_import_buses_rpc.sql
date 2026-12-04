-- ==============================================================================
-- Migration: Atomic Batch Import RPC for Bus Registry (buses + bus_cameras)
-- Ensures all buses and their child camera rows commit or roll back together
-- in a single PostgreSQL transaction.
-- ==============================================================================

CREATE OR REPLACE FUNCTION public.batch_import_buses(p_buses JSONB)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_item JSONB;
  v_cam JSONB;
  v_bus_id UUID;
  v_inserted_count INTEGER := 0;
  v_camera_count INTEGER := 0;
  v_cam_order INTEGER;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  IF NOT public.auth_has_permission('buses.manage') THEN
    RAISE EXCEPTION 'Insufficient permissions to manage buses';
  END IF;

  IF p_buses IS NULL OR jsonb_typeof(p_buses) <> 'array' OR jsonb_array_length(p_buses) = 0 THEN
    RAISE EXCEPTION 'At least one bus record is required for batch import';
  END IF;

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_buses)
  LOOP
    INSERT INTO public.buses (
      organization_id,
      region_id,
      depot_id,
      registration_number,
      wifi_ip,
      active,
      created_by
    )
    VALUES (
      (v_item ->> 'organization_id')::UUID,
      (v_item ->> 'region_id')::UUID,
      (v_item ->> 'depot_id')::UUID,
      upper(trim(v_item ->> 'registration_number')),
      NULLIF(trim(COALESCE(v_item ->> 'wifi_ip', '')), ''),
      COALESCE((v_item ->> 'active')::BOOLEAN, true),
      auth.uid()
    )
    RETURNING id INTO v_bus_id;

    v_inserted_count := v_inserted_count + 1;

    IF jsonb_typeof(v_item -> 'cameras') = 'array' THEN
      v_cam_order := 0;
      FOR v_cam IN SELECT * FROM jsonb_array_elements(v_item -> 'cameras')
      LOOP
        IF NULLIF(trim(COALESCE(v_cam ->> 'camera_ip', '')), '') IS NOT NULL THEN
          INSERT INTO public.bus_cameras (
            bus_id,
            camera_ip,
            label,
            serial_number,
            maker,
            display_order
          )
          VALUES (
            v_bus_id,
            trim(v_cam ->> 'camera_ip'),
            NULLIF(trim(COALESCE(v_cam ->> 'label', '')), ''),
            NULLIF(trim(COALESCE(v_cam ->> 'serial_number', '')), ''),
            NULLIF(trim(COALESCE(v_cam ->> 'maker', '')), ''),
            COALESCE((v_cam ->> 'display_order')::INTEGER, v_cam_order)
          );
          v_camera_count := v_camera_count + 1;
          v_cam_order := v_cam_order + 1;
        END IF;
      END LOOP;
    END IF;
  END LOOP;

  RETURN jsonb_build_object(
    'inserted_buses', v_inserted_count,
    'inserted_cameras', v_camera_count
  );
END;
$$;

REVOKE ALL ON FUNCTION public.batch_import_buses(JSONB) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.batch_import_buses(JSONB) TO authenticated;
