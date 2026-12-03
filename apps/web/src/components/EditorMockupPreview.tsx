"use client";

import { useRef, useState } from "react";

export const EDITOR_TSHIRT_MOCKUP_SVG_URL = "https://pub-0ad8fb6584684739bddd9da2801df422.r2.dev/mockups/editor/templates/tshirtpatten.svg";
export const EDITOR_TSHIRT_MOCKUP_SVG_FALLBACK = "/editor/mockups/2d/tshirtpatten.svg";

type RotationDrag = {
  pointerId: number;
  startX: number;
  startRotation: number;
};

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

export default function EditorMockupPreview() {
  const [show3D, setShow3D] = useState(false);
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
        <span>{show3D ? "3D Mockup" : "SVG Mockup"}</span>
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
                className="relative h-[94%] w-[92%] cursor-grab touch-none rounded-lg border border-[#aeb4b9] bg-white shadow-[0_16px_28px_rgba(31,41,55,0.22)] [transform-style:preserve-3d] active:cursor-grabbing"
                style={{ transform: `rotateX(-7deg) rotateY(${rotation}deg)` }}
                onPointerDown={startRotationDrag}
                onPointerMove={moveRotationDrag}
                onPointerUp={endRotationDrag}
                onPointerCancel={endRotationDrag}
                onLostPointerCapture={endRotationDrag}
                data-editor-mockup-3d-surface="true"
              >
                <div className="absolute inset-0 overflow-hidden rounded-lg bg-white" style={{ transform: "translateZ(1px)", backfaceVisibility: "hidden" }}>
                  <MockupSvgSurface />
                </div>
                <div className="absolute inset-0 overflow-hidden rounded-lg bg-white" style={{ transform: "rotateY(180deg) translateZ(1px)", backfaceVisibility: "hidden" }}>
                  <MockupSvgSurface />
                </div>
                <div className="pointer-events-none absolute inset-0 rounded-lg bg-gradient-to-br from-white/30 via-transparent to-black/15" />
              </div>
            </div>
          ) : (
            <div className="absolute inset-2 overflow-hidden rounded-md" data-editor-mockup-2d="true">
              <MockupSvgSurface />
            </div>
          )}
        </div>
        <button
          type="button"
          aria-label={show3D ? "Show SVG mockup" : "Open 3D mockup"}
          aria-pressed={show3D}
          title={show3D ? "Show SVG mockup" : "Open 3D mockup"}
          onClick={() => setShow3D((current) => !current)}
          className="absolute -right-2.5 top-1/2 flex h-4 w-4 -translate-y-1/2 items-center justify-center rounded-full bg-emerald-500 shadow-sm ring-2 ring-white outline-none hover:bg-emerald-600 focus-visible:ring-2 focus-visible:ring-emerald-700"
          data-editor-3d-toggle="true"
        >
          <span className="sr-only">{show3D ? "Return to SVG mockup" : "View mockup in 3D"}</span>
        </button>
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
