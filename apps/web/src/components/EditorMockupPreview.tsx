"use client";

import { useRef, useState } from "react";

export const EDITOR_TSHIRT_MOCKUP_SVG_URL = "https://pub-0ad8fb6584684739bddd9da2801df422.r2.dev/mockups/t%20shirt%20patten.svg";
export const EDITOR_TSHIRT_MOCKUP_SVG_FALLBACK = "/editor/mockups/2d/tshirtpatten.svg";

type RotationDrag = {
  pointerId: number;
  startX: number;
  startRotation: number;
};

type ShirtFace = "front" | "back";

// These are the named panels in the revised R2 SVG. The 3D trial keeps the SVG as
// the source of truth for panel semantics, then places the panels into one shirt face.
const SOURCE_PANEL_IDS = ["front-body", "back-body", "left-sleeve", "right-sleeve"] as const;
const TORSO_PATH = "M270 118 L350 76 Q500 205 650 76 L730 118 L730 1090 L270 1090Z";
const LEFT_SLEEVE_PATH = "M270 135 L178 190 L78 292 L178 438 L270 378Z";
const RIGHT_SLEEVE_PATH = "M730 135 L822 190 L922 292 L822 438 L730 378Z";
const FRONT_NECK_PATH = "M350 122 Q500 220 650 122";
const BACK_NECK_PATH = "M370 112 Q500 156 630 112";

function MockupSvgSurface() {
  return (
    <svg
      viewBox="0 0 3000 3500"
      role="img"
      aria-label="T-shirt SVG mockup"
      className="h-full w-full"
      preserveAspectRatio="xMidYMid meet"
    >
      <image
        href={EDITOR_TSHIRT_MOCKUP_SVG_URL}
        onError={(event) => {
          event.currentTarget.setAttribute("href", EDITOR_TSHIRT_MOCKUP_SVG_FALLBACK);
        }}
        x="0"
        y="0"
        width="3000"
        height="3500"
        preserveAspectRatio="xMidYMid meet"
      />
    </svg>
  );
}

function TShirtFace({ face }: { face: ShirtFace }) {
  const gradientId = `editor-shirt-fabric-${face}`;
  return (
    <svg
      viewBox="0 0 1000 1200"
      role="img"
      aria-label={`${face === "front" ? "Front" : "Back"} connected T-shirt panels`}
      className="h-full w-full"
    >
      <defs>
        <linearGradient id={gradientId} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#f7f8f9" />
          <stop offset="0.5" stopColor="#d8dde1" />
          <stop offset="1" stopColor="#aab2b8" />
        </linearGradient>
      </defs>
      <g data-source-panel={SOURCE_PANEL_IDS[2]}>
        <path d={LEFT_SLEEVE_PATH} fill={`url(#${gradientId})`} stroke="#7c8790" strokeWidth="7" strokeLinejoin="round" />
      </g>
      <g data-source-panel={SOURCE_PANEL_IDS[3]}>
        <path d={RIGHT_SLEEVE_PATH} fill={`url(#${gradientId})`} stroke="#7c8790" strokeWidth="7" strokeLinejoin="round" />
      </g>
      <g data-source-panel={face === "front" ? SOURCE_PANEL_IDS[0] : SOURCE_PANEL_IDS[1]}>
        <path d={TORSO_PATH} fill={`url(#${gradientId})`} stroke="#7c8790" strokeWidth="7" strokeLinejoin="round" />
      </g>
      <path d="M270 135 L270 1090 M730 135 L730 1090" fill="none" stroke="#8d979e" strokeWidth="4" opacity=".55" />
      <path d="M178 438 L270 378 M822 438 L730 378" fill="none" stroke="#879198" strokeWidth="5" opacity=".8" />
      <path d={face === "front" ? FRONT_NECK_PATH : BACK_NECK_PATH} fill="none" stroke="#879198" strokeWidth="9" strokeLinecap="round" opacity=".85" />
      <path d="M130 292 L178 438 M870 292 L822 438" fill="none" stroke="#9aa3a9" strokeWidth="5" opacity=".6" />
    </svg>
  );
}

export default function EditorMockupPreview({ mode = "2d" }: { mode?: "2d" | "3d" }) {
  const show3D = mode === "3d";
  const [rotation, setRotation] = useState(18);
  const rotationDragRef = useRef<RotationDrag | null>(null);

  function startRotationDrag(event: React.PointerEvent<HTMLDivElement>) {
    if (event.button !== 0 || !event.isPrimary) return;
    event.preventDefault();
    event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
    rotationDragRef.current = { pointerId: event.pointerId, startX: event.clientX, startRotation: rotation };
  }

  function moveRotationDrag(event: React.PointerEvent<HTMLDivElement>) {
    const drag = rotationDragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    event.preventDefault();
    event.stopPropagation();
    const degrees = drag.startRotation + (event.clientX - drag.startX) * 1.2;
    setRotation(((degrees % 360) + 360) % 360);
  }

  function endRotationDrag(event: React.PointerEvent<HTMLDivElement>) {
    if (rotationDragRef.current?.pointerId === event.pointerId) rotationDragRef.current = null;
  }

  return (
    <div data-editor-mockup-preview="true" className="w-full">
      <div className="mb-1.5 flex items-center justify-between px-1 text-[10px] text-text-secondary">
        <span>{show3D ? "3D Mockup · connected SVG panels" : "SVG Mockup"}</span>
        {show3D && <span aria-live="polite">{Math.round(rotation)}°</span>}
      </div>
      <div className="relative overflow-visible">
        <div
          className="relative aspect-[6/7] w-full overflow-hidden rounded-lg border border-border bg-white shadow-sm"
          data-editor-mockup-view={show3D ? "3d" : "svg"}
        >
          {show3D ? (
            <div className="absolute inset-2 flex items-center justify-center [perspective:900px]" data-editor-mockup-interactive="true">
              <div
                className="relative h-[94%] w-[92%] cursor-grab touch-none active:cursor-grabbing [transform-style:preserve-3d]"
                style={{ transform: `rotateX(-7deg) rotateY(${rotation}deg)` }}
                onPointerDown={startRotationDrag}
                onPointerMove={moveRotationDrag}
                onPointerUp={endRotationDrag}
                onPointerCancel={endRotationDrag}
                onLostPointerCapture={endRotationDrag}
                data-editor-mockup-3d-surface="true"
                data-editor-mockup-panel-source={SOURCE_PANEL_IDS.join(",")}
              >
                <div className="absolute inset-0 overflow-hidden rounded-[18%] border border-white/60 bg-[#c7cdd1] shadow-[0_28px_38px_rgba(38,48,57,0.3)] [backface-visibility:hidden] [transform:translateZ(10px)]">
                  <TShirtFace face="front" />
                </div>
                <div className="absolute inset-0 overflow-hidden rounded-[18%] border border-white/50 bg-[#b8c0c5] shadow-[0_28px_38px_rgba(38,48,57,0.22)] [backface-visibility:hidden] [transform:rotateY(180deg) translateZ(10px)]">
                  <TShirtFace face="back" />
                </div>
                <div className="pointer-events-none absolute inset-[3%] rounded-[18%] bg-gradient-to-br from-white/35 via-transparent to-black/20 [transform:translateZ(20px)]" />
              </div>
            </div>
          ) : (
            <div className="absolute inset-2 overflow-hidden rounded-md" data-editor-mockup-2d="true">
              <MockupSvgSurface />
            </div>
          )}
        </div>
      </div>
      {show3D && (
        <label className="mt-2 flex items-center gap-2 px-1 text-[10px] text-text-secondary">
          <span>Rotate</span>
          <input
            aria-label="3D mockup rotation"
            type="range"
            min={0}
            max={360}
            step={1}
            value={rotation}
            onChange={(event) => setRotation(Number(event.target.value))}
            className="min-w-0 flex-1 accent-emerald-500"
          />
          <span className="w-8 text-right tabular-nums">{Math.round(rotation)}°</span>
        </label>
      )}
    </div>
  );
}
