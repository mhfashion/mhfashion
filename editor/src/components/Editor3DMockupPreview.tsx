"use client";

import { useId, useState } from "react";
import EditorArtworkLayers from "@/components/EditorArtworkLayers";
import type { EditorArtworkLayer, MaskBrushMode } from "@/lib/editor-layers";

type Point = { x: number; y: number };
type Face = "front" | "back";

// The source SVG contains separate front/back body pieces and two upper sleeve
// pieces. These normalized paths keep those pieces separate in the 3D face so
// the preview is assembled as a shirt rather than rendered as one flat card.
const TORSO_PATH = "M270 118 L350 76 Q500 205 650 76 L730 118 L730 1090 L270 1090Z";
const LEFT_SLEEVE_PATH = "M270 135 L178 190 L78 292 L178 438 L270 378Z";
const RIGHT_SLEEVE_PATH = "M730 135 L822 190 L922 292 L822 438 L730 378Z";
const FRONT_NECK = "M350 122 Q500 220 650 122";
const BACK_NECK = "M370 112 Q500 156 630 112";

function TShirtFace({
  face,
  layers,
  layerOffsets,
  layerScales,
  layerOrigins,
  layerRotations,
  selectedMaskLayerId,
  maskBrushMode,
}: {
  face: Face;
  layers: EditorArtworkLayer[];
  layerOffsets: Record<string, Point>;
  layerScales: Record<string, Point>;
  layerOrigins: Record<string, Point>;
  layerRotations: Record<string, number>;
  selectedMaskLayerId: string | null;
  maskBrushMode: MaskBrushMode;
}) {
  const id = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const clipId = `editor-3d-shirt-${face}-${id}`;
  const artworkWidth = 460;
  const artworkHeight = 700;
  return (
    <svg viewBox="0 0 1000 1200" role="img" aria-label={`3D T-shirt ${face} preview`} className="h-full w-full">
      <defs>
        <clipPath id={clipId}><path d={TORSO_PATH} /></clipPath>
        <linearGradient id={`${clipId}-fabric`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#f7f8f9" />
          <stop offset="0.5" stopColor="#d8dde1" />
          <stop offset="1" stopColor="#aab2b8" />
        </linearGradient>
      </defs>
      <path d={LEFT_SLEEVE_PATH} fill={`url(#${clipId}-fabric)`} stroke="#7c8790" strokeWidth="7" strokeLinejoin="round" />
      <path d={RIGHT_SLEEVE_PATH} fill={`url(#${clipId}-fabric)`} stroke="#7c8790" strokeWidth="7" strokeLinejoin="round" />
      <path d={TORSO_PATH} fill={`url(#${clipId}-fabric)`} stroke="#7c8790" strokeWidth="7" strokeLinejoin="round" />
      <g clipPath={`url(#${clipId})`}>
        <g transform={`translate(${(1000 - artworkWidth) / 2} 250) scale(${artworkWidth / 1000} ${artworkHeight / 1200})`}>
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
        <path d="M270 135 L270 1090 M730 135 L730 1090" fill="none" stroke="#8d979e" strokeWidth="4" opacity=".55" />
        <path d="M178 438 L270 378 M822 438 L730 378" fill="none" stroke="#879198" strokeWidth="5" opacity=".8" />
        <path d={face === "front" ? FRONT_NECK : BACK_NECK} fill="none" stroke="#879198" strokeWidth="9" strokeLinecap="round" opacity=".85" />
        <path d="M130 292 L178 438 M870 292 L822 438" fill="none" stroke="#9aa3a9" strokeWidth="5" opacity=".6" />
      </g>
    </svg>
  );
}

export default function Editor3DMockupPreview({
  layers,
  layerOffsets,
  layerScales,
  layerOrigins,
  layerRotations,
  selectedMaskLayerId,
  maskBrushMode,
  templateUrl,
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
  const [rotation, setRotation] = useState(-16);
  const [tilt, setTilt] = useState(-4);
  const sharedData = { layers, layerOffsets, layerScales, layerOrigins, layerRotations, selectedMaskLayerId, maskBrushMode };

  return (
    <div className="flex h-full w-full flex-col bg-[radial-gradient(circle_at_50%_30%,#ffffff,#d8dde2)] p-3" data-3d-template-source={templateUrl}>
      <div className="relative min-h-0 flex-1 [perspective:1200px]">
        <div
          className="absolute left-1/2 top-1/2 h-[86%] w-[70%] -translate-x-1/2 -translate-y-1/2 [transform-style:preserve-3d] transition-transform duration-150"
          style={{ transform: `translate(-50%, -50%) rotateX(${tilt}deg) rotateY(${rotation}deg)` }}
          data-3d-mockup-surface
        >
          <div className="absolute inset-0 overflow-hidden rounded-[18%] border border-white/60 bg-[#c7cdd1] shadow-[0_28px_38px_rgba(38,48,57,0.3)] [backface-visibility:hidden] [transform:translateZ(10px)]">
            <TShirtFace face="front" {...sharedData} />
          </div>
          <div className="absolute inset-0 overflow-hidden rounded-[18%] border border-white/50 bg-[#b8c0c5] shadow-[0_28px_38px_rgba(38,48,57,0.22)] [backface-visibility:hidden] [transform:rotateY(180deg) translateZ(10px)]">
            <TShirtFace face="back" {...sharedData} />
          </div>
          <div className="pointer-events-none absolute inset-[3%] rounded-[18%] bg-gradient-to-br from-white/35 via-transparent to-black/20 [transform:translateZ(20px)]" />
        </div>
      </div>
      <div className="mt-2 grid grid-cols-2 gap-2 rounded-lg border border-border/70 bg-bg-surface/85 px-2 py-1.5 text-[10px] text-text-secondary">
        <label className="flex items-center gap-2">Rotate <input aria-label="3D T-shirt rotation" type="range" min={-55} max={55} value={rotation} onChange={(event) => setRotation(Number(event.target.value))} className="min-w-0 flex-1 accent-[var(--accent)]" /><span className="w-8 text-right">{rotation}°</span></label>
        <label className="flex items-center gap-2">Tilt <input aria-label="3D T-shirt tilt" type="range" min={-18} max={18} value={tilt} onChange={(event) => setTilt(Number(event.target.value))} className="min-w-0 flex-1 accent-[var(--accent)]" /><span className="w-8 text-right">{tilt}°</span></label>
      </div>
    </div>
  );
}
