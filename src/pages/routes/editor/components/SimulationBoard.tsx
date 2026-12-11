import { memo, useLayoutEffect, useRef, useState } from "react";
import { FormProvider, useForm } from "react-hook-form";
import { DisplayEditor } from "@/features/simulation/components/DisplayEditor";
import { getDefaultSingleSimulation } from "@/config/constants/defaultRouteValues";
import type { DisplayConfigPostRequest, Simulation } from "@/shared/types/routeConfigV2";
import { RouteLedBezel } from "./RouteLedBezel";

const EMPTY_SLIDE = getDefaultSingleSimulation("");

type Playback = {
  paused: boolean;
  scale?: number;
  onVisualComplete?: () => void;
  onVisualUnavailable?: () => void;
};

function EditorBoard({
  slide,
  splitRoute,
  paused,
  scale,
  onVisualComplete,
  onVisualUnavailable,
}: {
  slide: Simulation;
  splitRoute: boolean;
  paused: boolean;
  scale?: number;
  onVisualComplete?: () => void;
  onVisualUnavailable?: () => void;
}) {
  const form = useForm<DisplayConfigPostRequest>({ defaultValues: { is_split_route: splitRoute } });
  return (
    <FormProvider {...form}>
      <DisplayEditor
        listIndex={0}
        simulation={slide}
        stopScroll={paused}
        speedScale={scale}
        bitmapTimeoutMs={onVisualComplete ? 2500 : undefined}
        onVisualComplete={onVisualComplete}
        onVisualUnavailable={onVisualUnavailable}
      />
    </FormProvider>
  );
}

export function simulationSlideText(slide?: Simulation) {
  return slide ? Object.values(slide.texts).map(zone => zone?.text?.trim()).filter(Boolean).join(" · ") : "";
}

export const SimulationBoard = memo(function SimulationBoard({
  slide, splitRoute, hidden, ...playback
}: Playback & { slide?: Simulation; splitRoute: boolean; hidden?: boolean }) {
  const viewport = useRef<HTMLDivElement>(null);
  const matrix = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState<{ width: number; height: number; scale: number }>();

  useLayoutEffect(() => {
    const area = viewport.current;
    const content = matrix.current;
    if (!area || !content || hidden) return;
    const fit = () => {
      const width = content.offsetWidth;
      const height = content.offsetHeight;
      if (!width || !height || !area.clientWidth) return;
      // The black bezel padding and border together take up 20 pixels.
      const scale = Math.min(1, Math.max(1, area.clientWidth - 20) / width);
      setSize(previous => previous?.width === width * scale && previous.height === height * scale
        ? previous : { width: width * scale, height: height * scale, scale });
    };
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(area);
    observer.observe(content);
    return () => observer.disconnect();
  }, [hidden]);

  return (
    <div ref={viewport} hidden={hidden} className="w-full">
      <div className="flex justify-center" role="img" aria-label={simulationSlideText(slide) || "Empty LED board"}>
        <RouteLedBezel framed={false}>
          <div style={{ width: size?.width, height: size?.height }}>
            <div ref={matrix} inert className="w-max origin-top-left" style={{ transform: size ? `scale(${size.scale})` : undefined }}>
              <EditorBoard
                slide={slide ?? EMPTY_SLIDE}
                splitRoute={splitRoute}
                paused={playback.paused}
                scale={playback.scale}
                onVisualComplete={playback.onVisualComplete}
                onVisualUnavailable={playback.onVisualUnavailable}
              />
            </div>
          </div>
        </RouteLedBezel>
      </div>
    </div>
  );
});
