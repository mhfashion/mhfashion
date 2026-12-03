"use client";

import { useId } from "react";
import EditorArtworkLayers from "@/components/EditorArtworkLayers";
import type { EditorArtworkLayer, MaskBrushMode } from "@/lib/editor-layers";

export const EDITOR_2D_MOCKUP_TEMPLATE_KEY = "mockups/editor/templates/tshirtpatten.svg";
const r2Origin = typeof process !== "undefined" ? process.env.NEXT_PUBLIC_R2_PUBLIC_URL?.replace(/\/$/, "") : undefined;
export const EDITOR_2D_MOCKUP_TEMPLATE_URL = r2Origin
  ? `${r2Origin}/${EDITOR_2D_MOCKUP_TEMPLATE_KEY}`
  : "/editor/mockups/2d/tshirtpatten.svg";

type Point = { x: number; y: number };

type PrintArea = {
  id: "front" | "back";
  x: number;
  y: number;
  width: number;
  height: number;
};

const TSHIRT_VIEWBOX = { width: 3000, height: 3500 } as const;
const TSHIRT_PRINT_AREAS: PrintArea[] = [
  { id: "front", x: 350, y: 1710, width: 850, height: 1080 },
  { id: "back", x: 1850, y: 1710, width: 850, height: 1080 },
];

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
  layerOffsets: Record<string, Point>;
  layerScales: Record<string, Point>;
  layerOrigins: Record<string, Point>;
  layerRotations: Record<string, number>;
  selectedMaskLayerId: string | null;
  maskBrushMode: MaskBrushMode;
  templateUrl?: string;
}) {
  const clipId = `editor-2d-mockup-print-${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;
  const sourceIsTShirt = templateUrl.includes("tshirtpatten") || templateUrl.includes("tshirt");
  const viewBox = sourceIsTShirt ? TSHIRT_VIEWBOX : { width: 1400, height: 780 };
  const printAreas = sourceIsTShirt
    ? TSHIRT_PRINT_AREAS
    : [
        { id: "front" as const, x: 155, y: 205, width: 250, height: 300 },
        { id: "back" as const, x: 555, y: 205, width: 250, height: 300 },
      ];

  return (
    <svg viewBox={`0 0 ${viewBox.width} ${viewBox.height}`} role="img" aria-label="2D T-shirt mockup template" className="h-full w-full">
      <image href={templateUrl} x="0" y="0" width={viewBox.width} height={viewBox.height} preserveAspectRatio="none" />
      <defs>
        {printAreas.map((area) => (
          <clipPath key={area.id} id={`${clipId}-${area.id}`}>
            <rect x={area.x} y={area.y} width={area.width} height={area.height} rx={sourceIsTShirt ? 12 : 4} />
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
