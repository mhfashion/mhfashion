"use client";

import { useId } from "react";
import EditorArtworkLayers from "@/components/EditorArtworkLayers";
import type { EditorArtworkLayer, MaskBrushMode } from "@/lib/editor-layers";

export const EDITOR_2D_MOCKUP_TEMPLATE_KEY = "mockups/editor/templates/garment-panels.svg";
const r2Origin = typeof process !== "undefined" ? process.env.NEXT_PUBLIC_R2_PUBLIC_URL?.replace(/\/$/, "") : undefined;
export const EDITOR_2D_MOCKUP_TEMPLATE_URL = r2Origin
  ? `${r2Origin}/${EDITOR_2D_MOCKUP_TEMPLATE_KEY}`
  : "/editor/mockups/2d/garment-panels.svg";

export default function Editor2DMockupTemplate({
  layers,
  layerOffsets,
  layerScales,
  layerOrigins,
  layerRotations,
  selectedMaskLayerId,
  maskBrushMode,
  templateUrl = EDITOR_2D_MOCKUP_TEMPLATE_URL,
}: {
  layers: EditorArtworkLayer[];
  layerOffsets: Record<string, { x: number; y: number }>;
  layerScales: Record<string, { x: number; y: number }>;
  layerOrigins: Record<string, { x: number; y: number }>;
  layerRotations: Record<string, number>;
  selectedMaskLayerId: string | null;
  maskBrushMode: MaskBrushMode;
  templateUrl?: string;
}) {
  const clipId = `editor-2d-mockup-print-${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;
  const printAreas = [
    { id: "front", x: 155, y: 205, width: 250, height: 300 },
    { id: "back", x: 555, y: 205, width: 250, height: 300 },
    { id: "cap-front", x: 1013, y: 190, width: 174, height: 195 },
    { id: "cap-back", x: 1015, y: 470, width: 170, height: 145 },
  ];

  return (
    <svg viewBox="0 0 1400 780" role="img" aria-label="2D garment mockup template" className="h-full w-full">
      <image href={templateUrl} x="0" y="0" width="1400" height="780" preserveAspectRatio="none" />
      <defs>
        {printAreas.map((area) => (
          <clipPath key={area.id} id={`${clipId}-${area.id}`}>
            <rect x={area.x} y={area.y} width={area.width} height={area.height} rx="4" />
          </clipPath>
        ))}
      </defs>
      {printAreas.map((area) => {
        const scaleX = area.width / 1000;
        const scaleY = area.height / 1200;
        return (
          <g key={area.id} clipPath={`url(#${clipId}-${area.id})`} opacity="0.98">
            <g transform={`translate(${area.x} ${area.y}) scale(${scaleX} ${scaleY})`}>
              <EditorArtworkLayers
                layers={layers}
                layerOffsets={layerOffsets}
                layerScales={layerScales}
                layerOrigins={layerOrigins}
                layerRotations={layerRotations}
                selectedMaskLayerId={selectedMaskLayerId}
                maskBrushMode={maskBrushMode}
              />
            </g>
          </g>
        );
      })}
    </svg>
  );
}
