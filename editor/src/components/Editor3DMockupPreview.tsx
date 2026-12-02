"use client";

import { useState } from "react";
import Editor2DMockupTemplate, { EDITOR_2D_MOCKUP_TEMPLATE_URL } from "@/components/Editor2DMockupTemplate";
import type { EditorArtworkLayer, MaskBrushMode } from "@/lib/editor-layers";

type Point = { x: number; y: number };

export default function Editor3DMockupPreview({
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
  const [rotation, setRotation] = useState(-12);
  const [tilt, setTilt] = useState(-5);
  const sharedData = { layers, layerOffsets, layerScales, layerOrigins, layerRotations, selectedMaskLayerId, maskBrushMode, templateUrl };

  return (
    <div className="flex h-full w-full flex-col bg-[radial-gradient(circle_at_50%_35%,#ffffff,#e5e7eb)] p-3">
      <div className="relative min-h-0 flex-1 [perspective:1100px]">
        <div
          className="absolute left-1/2 top-1/2 w-[92%] -translate-x-1/2 -translate-y-1/2 rounded-xl border border-[#a58be8]/70 bg-white shadow-[0_24px_36px_rgba(45,35,70,0.22)] transition-transform duration-150 [transform-style:preserve-3d]"
          style={{ transform: `translate(-50%, -50%) rotateX(${tilt}deg) rotateY(${rotation}deg)` }}
          data-3d-mockup-surface
        >
          <div className="overflow-hidden rounded-xl [backface-visibility:hidden]">
            <Editor2DMockupTemplate {...sharedData} />
          </div>
          <div className="pointer-events-none absolute inset-0 rounded-xl bg-gradient-to-br from-white/35 via-transparent to-black/20" />
        </div>
      </div>
      <div className="mt-2 grid grid-cols-2 gap-2 rounded-lg border border-border/70 bg-bg-surface/85 px-2 py-1.5 text-[10px] text-text-secondary">
        <label className="flex items-center gap-2">Rotate <input aria-label="3D mockup rotation" type="range" min={-35} max={35} value={rotation} onChange={(event) => setRotation(Number(event.target.value))} className="min-w-0 flex-1 accent-[var(--accent)]" /><span className="w-8 text-right">{rotation}°</span></label>
        <label className="flex items-center gap-2">Tilt <input aria-label="3D mockup tilt" type="range" min={-18} max={12} value={tilt} onChange={(event) => setTilt(Number(event.target.value))} className="min-w-0 flex-1 accent-[var(--accent)]" /><span className="w-8 text-right">{tilt}°</span></label>
      </div>
    </div>
  );
}
