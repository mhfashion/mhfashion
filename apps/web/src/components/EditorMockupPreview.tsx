"use client";

import * as THREE from "three";
import { SVGLoader } from "three/examples/jsm/loaders/SVGLoader.js";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import type { DesignMockupPlacement } from "@/lib/design-draft";
import { mockupPlacementFrame, mockupPlacementOuterTransform } from "@/lib/mockup-transform";
import type { EditorProduct } from "@/lib/editor-product";
import { PHONE_MOCKUP, mockupPrintAreaFor, printAreaFromArtwork, type EditorMockupDefinition, type EditorMockupPanel, type MockupPanelBounds, type MockupPanelId } from "@/lib/editor-mockups";
import { mergeSvgMockupConfig, parseSvgMockup, type SvgMockupReading } from "@/lib/svg-mockup";
import { artworkTextureDocument, inlineArtworkImages, MOCKUP_PANEL_BOUNDS } from "@/lib/glb-panel-mapping";
import { buildSvgModelAssembly, svgModelPlacementFor, type SvgModelAssembly, type SvgModelPanelLayout, type SvgModelPlacement } from "@/lib/svg-model";

export const EDITOR_TSHIRT_MOCKUP_SVG_URL = "https://pub-0ad8fb6584684739bddd9da2801df422.r2.dev/mockups/t%20shirt%20patten.svg";
export const EDITOR_TSHIRT_MOCKUP_SVG_FALLBACK = "/editor/mockups/2d/tshirtpatten.svg";

const SOURCE_PANEL_IDS = ["front-body", "back-body", "left-sleeve", "right-sleeve"] as const;
/** The camera fits the assembled garment's bounding sphere, so 1 is the exact fit. */
const EDITOR_FIT_MARGIN = 1;
// The supplied cutting SVG uses this colour for all four source panels (.st0).
const SVG_MOCKUP_COLOR = "#ED1E24";
const TORSO_PATH = "M270 118 L350 76 Q500 205 650 76 L730 118 L730 1090 L270 1090Z";
const LEFT_SLEEVE_PATH = "M270 135 L178 190 L78 292 L178 438 L270 378Z";
const RIGHT_SLEEVE_PATH = "M730 135 L822 190 L922 292 L822 438 L730 378Z";
const FRONT_NECK_PATH = "M350 122 Q500 220 650 122";
const BACK_NECK_PATH = "M370 112 Q500 156 630 112";
const PANEL_PATHS = {
  "front-body": "M265.6,1475.6l322.3-80.6c0,0-32.6,214.3,178.3,272.6c0,0,209.1-5.1,204-272.6l315.4,85.7c0,0-137.1,481.7,109.7,495.4v1129.7H152.4V1979.6C152.4,1979.6,406.1,2025.9,265.6,1475.6z",
  "back-body": "M1618.1,1975.3l1.7,1131.4l1244.6,3.4V1975.3c0,0-224.6,42.9-114.9-497.1l-324-87.4c0,0-130.3,113.1-372,6.9l-325.7,85.7C1727.9,1483.3,1858.1,1977,1618.1,1975.3z",
  "left-sleeve": "M325.6,645.9L437,947.6v36l-8.6,18.9l804.1,6.9l-20.7-46.3l114.9-317.1h-68.6c0,0-108-54.9-144-123.4c0,0-80.6-92.6-202.3-113.1H742.1c0,0-139.8,15.3-258.9,178.3c0,0-46.3,51.4-73.7,54.9L325.6,645.9z",
  "right-sleeve": "M1644.7,645.9l111.4,301.7v36l-8.6,18.9l804.1,6.9L2531,963l114.9-317.1h-68.6c0,0-108-54.9-144-123.4c0,0-80.6-92.6-202.3-113.1h-169.7c0,0-139.8,15.3-258.9,178.3c0,0-46.3,51.4-73.7,54.9L1644.7,645.9z",
} as const;
export const MOCKUP_PANEL_ARTWORK_TRANSFORMS = {
  "front-body": { x: 152, y: 1395, scaleX: 1.245, scaleY: 1.0125 },
  "back-body": { x: 1618, y: 1478, scaleX: 1.245, scaleY: 1.36 },
  "left-sleeve": { x: 325, y: 330, scaleX: 1.15, scaleY: 0.58 },
  "right-sleeve": { x: 1645, y: 330, scaleX: 1.15, scaleY: 0.58 },
} as const;

// Every product's 3D mockup is the combination of the SVG paths in its SVG mockup. The T-shirt has
// an authored GLB that already assembles those four panels; a product without a GLB (the phone
// cover) extrudes its own panel path into a 3D model at runtime.
const TSHIRT_MOCKUP: EditorMockupDefinition = {
  product: "T-Shirt",
  label: "T-shirt SVG mockup",
  svgUrl: EDITOR_TSHIRT_MOCKUP_SVG_URL,
  svgFallback: EDITOR_TSHIRT_MOCKUP_SVG_FALLBACK,
  panels: Object.fromEntries(
    (Object.keys(PANEL_PATHS) as MockupPanelId[]).map((panel) => [
      panel,
      { path: PANEL_PATHS[panel], artwork: MOCKUP_PANEL_ARTWORK_TRANSFORMS[panel], bounds: MOCKUP_PANEL_BOUNDS[panel] },
    ]),
  ) as Record<MockupPanelId, EditorMockupPanel>,
  viewBox: { x: 0, y: 0, width: 3000, height: 3500 },
  printAreas: [
    printAreaFromArtwork("front", MOCKUP_PANEL_ARTWORK_TRANSFORMS["front-body"], "print-area-front"),
    printAreaFromArtwork("back", MOCKUP_PANEL_ARTWORK_TRANSFORMS["back-body"], "print-area-back"),
  ],
  defaultPanel: "front-body",
  modelColor: SVG_MOCKUP_COLOR,
  fitMargin: EDITOR_FIT_MARGIN,
};

export const EDITOR_MOCKUPS: Record<EditorProduct, EditorMockupDefinition> = {
  "T-Shirt": TSHIRT_MOCKUP,
  Phone: PHONE_MOCKUP,
};

export function editorMockupFor(product: EditorProduct): EditorMockupDefinition {
  return EDITOR_MOCKUPS[product] ?? TSHIRT_MOCKUP;
}

type RotationDrag = { pointerId: number; startX: number; startY: number; startRotation: number };
type ShirtFace = "front" | "back";
export type { MockupPanelId };
export type MockupArtworkBounds = { x: number; y: number; width: number; height: number };
export type MockupArtworkPlacement = DesignMockupPlacement & { artworkSvg: string };

type PlacementPointerHandler = (event: ReactPointerEvent<SVGElement>) => void;

function MockupSvgSurface({ placements, config, showGrid, selectedPlacementId, onPlacementPointerDown, onPlacementPointerMove, onPlacementPointerUp }: { placements: MockupArtworkPlacement[]; config: EditorMockupDefinition; showGrid?: boolean; selectedPlacementId?: string | null; onPlacementPointerDown?: PlacementPointerHandler; onPlacementPointerMove?: PlacementPointerHandler; onPlacementPointerUp?: PlacementPointerHandler }) {
  const product = config.product;
  const panels = Object.keys(config.panels) as MockupPanelId[];
  const view = config.viewBox ?? { x: 0, y: 0, width: 3000, height: 3500 };
  const svgRef = useRef<SVGSVGElement>(null);
  const [unitScale, setUnitScale] = useState(1);
  const [hoveredHandle, setHoveredHandle] = useState<string | null>(null);
  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    const updateScale = () => {
      const rect = svg.getBoundingClientRect();
      if (rect.width && rect.height) setUnitScale(Math.min(rect.width / view.width, rect.height / view.height) || 1);
    };
    updateScale();
    const observer = new ResizeObserver(updateScale);
    observer.observe(svg);
    return () => observer.disconnect();
  }, [view.width, view.height]);
  const handleBoxScale = 10 / unitScale / 12;
  const rotateHitRadiusPx = 17;
  const rotateHitRadius = rotateHitRadiusPx / unitScale;
  const rotateBoxScale = 11 / unitScale / 20;
  const resizeHandles = [
    { key: "top-left", x: -1, y: -1, cursor: "cursor-nwse-resize", angle: 45 },
    { key: "top-center", x: 0, y: -1, cursor: "cursor-ns-resize", angle: 90 },
    { key: "top-right", x: 1, y: -1, cursor: "cursor-nesw-resize", angle: -45 },
    { key: "middle-left", x: -1, y: 0, cursor: "cursor-ew-resize", angle: 0 },
    { key: "middle-right", x: 1, y: 0, cursor: "cursor-ew-resize", angle: 0 },
    { key: "bottom-left", x: -1, y: 1, cursor: "cursor-nesw-resize", angle: -45 },
    { key: "bottom-center", x: 0, y: 1, cursor: "cursor-ns-resize", angle: 90 },
    { key: "bottom-right", x: 1, y: 1, cursor: "cursor-nwse-resize", angle: 45 },
  ];
  const resizeGlyph = (angle: number) => angle === 90
    ? "M0 -4.2v8.4M0 -4.2l-1.7 2.3M0 -4.2l1.7 2.3M0 4.2l-1.7-2.3M0 4.2l1.7 2.3"
    : angle === 0
      ? "M-4.2 0h8.4M-4.2 0l2.3-1.7M-4.2 0l2.3 1.7M4.2 0l-2.3-1.7M4.2 0l-2.3 1.7"
      : "M-3.6 -3.6 3.6 3.6M-3.6 -3.6h2.5M-3.6 -3.6v2.5M3.6 3.6h-2.5M3.6 3.6v-2.5";
  const pointerProps = {
    onPointerDown: onPlacementPointerDown,
    onPointerMove: onPlacementPointerMove,
    onPointerUp: onPlacementPointerUp,
    onPointerCancel: onPlacementPointerUp,
    onLostPointerCapture: onPlacementPointerUp,
  };
  return (
    <svg ref={svgRef} data-editor-mockup-svg="true" data-editor-mockup-product={product} viewBox={`${view.x} ${view.y} ${view.width} ${view.height}`} role="img" aria-label={config.label} className="h-full w-full" preserveAspectRatio="xMidYMid meet">
      <image
        href={config.svgUrl}
        onError={(event) => event.currentTarget.setAttribute("href", config.svgFallback)}
        x={view.x} y={view.y} width={view.width} height={view.height} preserveAspectRatio="xMidYMid meet"
      />
      <defs>
        <pattern id="editor-mockup-grid" width="300" height="350" patternUnits="userSpaceOnUse">
          <path d="M 300 0 L 0 0 0 350" fill="none" stroke="#3d84b8" strokeOpacity="0.48" strokeWidth="8" />
        </pattern>
      </defs>
      {panels.map((panel) => {
        const panelDef = config.panels[panel]!;
        const printArea = mockupPrintAreaFor(config, panel);
        const artwork = printArea?.artwork ?? panelDef.artwork;
        return (
          <g key={`panel-overlay-${panel}`}>
            <path data-editor-mockup-panel-path={panel} d={panelDef.path} fill="transparent" pointerEvents="none" />
            {showGrid && <path d={panelDef.path} fill="url(#editor-mockup-grid)" stroke="#3d84b8" strokeOpacity="0.7" strokeWidth="8" />}
            {placements.filter((placement) => placement.panel === panel).map((placement) => (
              <g key={placement.id} data-editor-mockup-placement-id={placement.id} transform={mockupPlacementOuterTransform(placement, artwork)}>
                <g transform={`translate(${artwork.x} ${artwork.y}) scale(${artwork.scaleX} ${artwork.scaleY})`} dangerouslySetInnerHTML={{ __html: placement.artworkSvg }} />
              </g>
            ))}
            {printArea && (
              <path d={printArea.path} fill="none" stroke="#f59e0b" strokeOpacity="0.75" strokeWidth="8" strokeDasharray="24 16" pointerEvents="none" data-editor-mockup-print-area={printArea.id} />
            )}
          </g>
        );
      })}
      {placements.filter((placement) => config.panels[placement.panel]).map((placement) => {
        const frame = mockupPlacementFrame(placement, mockupPrintAreaFor(config, placement.panel)?.artwork ?? config.panels[placement.panel]!.artwork);
        return (
          <g key={`placement-hit-${placement.id}`} transform={`translate(${frame.center.x} ${frame.center.y}) rotate(${frame.rotation})`}>
            <rect x={-frame.width / 2} y={-frame.height / 2} width={frame.width} height={frame.height} fill="#000000" fillOpacity="0.001" pointerEvents="all" data-editor-mockup-artwork-hit="true" data-editor-mockup-transform-hit="move" data-editor-mockup-placement-id={placement.id} aria-label="Select or move placed artwork" {...pointerProps} />
          </g>
        );
      })}
      {placements.filter((placement) => placement.id === selectedPlacementId && config.panels[placement.panel]).map((placement) => {
        const frame = mockupPlacementFrame(placement, mockupPrintAreaFor(config, placement.panel)?.artwork ?? config.panels[placement.panel]!.artwork);
        const rotation = ((Math.round(frame.rotation) % 360) + 360) % 360;
        const handleHitRadiusPx = Math.min(15, Math.max(5, Math.min(frame.width, frame.height) * unitScale * 0.3));
        const handleHitRadius = handleHitRadiusPx / unitScale;
        const rotateOffset = Math.max(58, (handleHitRadiusPx + rotateHitRadiusPx + 10) / unitScale);
        const labelWidth = 44 / unitScale;
        const labelHeight = 18 / unitScale;
        return (
          <g key={`selection-${placement.id}`} transform={`translate(${frame.center.x} ${frame.center.y}) rotate(${frame.rotation})`} data-editor-transform-controls="mockup" data-editor-mockup-placement-id={placement.id}>
            <rect x={-frame.width / 2} y={-frame.height / 2} width={frame.width} height={frame.height} fill="none" stroke="#4c9dff" strokeWidth="1.25" vectorEffect="non-scaling-stroke" pointerEvents="none" data-editor-mockup-selection="true" />
            <rect x={-frame.width / 2} y={-frame.height / 2} width={frame.width} height={frame.height} fill="#000000" fillOpacity="0.001" pointerEvents="all" data-editor-mockup-transform-hit="move" data-editor-mockup-placement-id={placement.id} aria-label="Move selected mockup artwork" {...pointerProps} />
            {resizeHandles.map((handle) => {
              const x = handle.x * frame.width / 2;
              const y = handle.y * frame.height / 2;
              return (
                <g key={handle.key} data-editor-mockup-resize-handle={handle.key} className={handle.cursor} onPointerEnter={() => setHoveredHandle(handle.key)} onPointerLeave={() => setHoveredHandle((current) => current === handle.key ? null : current)}>
                  <circle cx={x} cy={y} r={handleHitRadius} fill="transparent" pointerEvents="all" data-editor-mockup-transform-hit="resize" data-editor-mockup-resize-hit="true" data-editor-mockup-handle={handle.key} data-editor-mockup-placement-id={placement.id} aria-label={`Resize placed artwork ${handle.key}`} aria-description="Drag to resize. Hold Shift to stretch freely; hold Alt or Option to scale from the center." {...pointerProps} />
                  <g transform={`translate(${x} ${y}) rotate(${handle.angle}) scale(${handleBoxScale})`} pointerEvents="none">
                    <rect x="-6" y="-6" width="12" height="12" rx="2.5" fill="#ffffff" stroke="#4c9dff" strokeWidth="1.25" vectorEffect="non-scaling-stroke" />
                    {hoveredHandle === handle.key && <path d={resizeGlyph(handle.angle)} fill="none" stroke="#202124" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" data-resize-glyph="true" />}
                  </g>
                </g>
              );
            })}
            <circle cx="0" cy={frame.height / 2 + rotateOffset} r={rotateHitRadius} fill="transparent" pointerEvents="all" data-editor-mockup-transform-hit="rotate" data-editor-mockup-placement-id={placement.id} onPointerDown={onPlacementPointerDown} onPointerMove={onPlacementPointerMove} onPointerUp={onPlacementPointerUp} onPointerCancel={onPlacementPointerUp} onLostPointerCapture={onPlacementPointerUp} className="cursor-grab" aria-label="Rotate selected mockup artwork" aria-description="Drag to rotate. Hold Shift to snap to 15-degree increments." />
            <g transform={`translate(0 ${frame.height / 2 + rotateOffset}) scale(${rotateBoxScale})`} pointerEvents="none" data-rotate-handle="true">
              <circle r="10" fill="#ffffff" stroke="#4c9dff" strokeWidth="1.25" vectorEffect="non-scaling-stroke" />
              <path d="M2-5a5 5 0 1 0 3 7M2-5v3m0-3h3" fill="none" stroke="#202124" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" data-rotate-glyph="true" />
            </g>
            <g transform={`translate(${-labelWidth / 2} ${frame.height / 2 + rotateOffset + 20 / unitScale})`} data-rotation-angle="true" pointerEvents="none">
              <rect width={labelWidth} height={labelHeight} rx={labelHeight / 2} fill="#ffffff" fillOpacity="0.94" stroke="#4c9dff" strokeWidth="1" vectorEffect="non-scaling-stroke" />
              <text x={labelWidth / 2} y={labelHeight * 0.67} textAnchor="middle" fontSize={10 / unitScale} fontFamily="ui-sans-serif, system-ui" fill="#202124">{rotation}°</text>
            </g>
          </g>
        );
      })}
    </svg>
  );
}
function TShirtFace({ face }: { face: ShirtFace }) {
  const gradientId = `editor-shirt-fabric-${face}`;
  return (
    <svg viewBox="0 0 1000 1200" role="img" aria-label={`${face === "front" ? "Front" : "Back"} connected T-shirt panels`} className="h-full w-full">
      <defs><linearGradient id={gradientId} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#f7f8f9" /><stop offset="0.5" stopColor="#d8dde1" /><stop offset="1" stopColor="#aab2b8" /></linearGradient></defs>
      <g data-source-panel={SOURCE_PANEL_IDS[2]}><path d={LEFT_SLEEVE_PATH} fill={`url(#${gradientId})`} stroke="#7c8790" strokeWidth="7" strokeLinejoin="round" /></g>
      <g data-source-panel={SOURCE_PANEL_IDS[3]}><path d={RIGHT_SLEEVE_PATH} fill={`url(#${gradientId})`} stroke="#7c8790" strokeWidth="7" strokeLinejoin="round" /></g>
      <g data-source-panel={face === "front" ? SOURCE_PANEL_IDS[0] : SOURCE_PANEL_IDS[1]}><path d={TORSO_PATH} fill={`url(#${gradientId})`} stroke="#7c8790" strokeWidth="7" strokeLinejoin="round" /></g>
      <path d="M270 135 L270 1090 M730 135 L730 1090" fill="none" stroke="#8d979e" strokeWidth="4" opacity=".55" />
      <path d="M178 438 L270 378 M822 438 L730 378" fill="none" stroke="#879198" strokeWidth="5" opacity=".8" />
      <path d={face === "front" ? FRONT_NECK_PATH : BACK_NECK_PATH} fill="none" stroke="#879198" strokeWidth="9" strokeLinecap="round" opacity=".85" />
      <path d="M130 292 L178 438 M870 292 L822 438" fill="none" stroke="#9aa3a9" strokeWidth="5" opacity=".6" />
    </svg>
  );
}

function PhoneFace({ face }: { face: ShirtFace }) {
  const panel = PHONE_MOCKUP.panels[face === "front" ? "front-body" : "back-body"]!;
  const gradientId = `editor-phone-case-${face}`;
  const b = panel.bounds;
  return (
    <svg viewBox={`${b.x} ${b.y} ${b.width} ${b.height}`} role="img" aria-label={`${face === "front" ? "Front" : "Back"} phone cover`} className="h-full w-full">
      <defs>
        <linearGradient id={gradientId} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#eef1f4" /><stop offset="0.55" stopColor="#d5dade" /><stop offset="1" stopColor="#b7bec4" />
        </linearGradient>
      </defs>
      <path d={panel.path} fill={`url(#${gradientId})`} stroke="#7c8790" strokeWidth="7" strokeLinejoin="round" />
      {face === "front" ? (
        <>
          <rect x={b.x + 40} y={b.y + 60} width={b.width - 80} height={b.height - 120} rx="110" fill="#11171b" stroke="#39424a" strokeWidth="6" />
          <rect x={b.x + b.width / 2 - 150} y={b.y + 82} width="300" height="54" rx="27" fill="#0b0f12" />
        </>
      ) : (
        <>
          <rect x={b.x + 82} y={b.y + 92} width="360" height="360" rx="74" fill="#23282d" stroke="#4a545c" strokeWidth="6" />
          <circle cx={b.x + 172} cy={b.y + 182} r="58" fill="#10161b" stroke="#5c666e" strokeWidth="5" />
          <circle cx={b.x + 172} cy={b.y + 362} r="58" fill="#10161b" stroke="#5c666e" strokeWidth="5" />
          <circle cx={b.x + 352} cy={b.y + 182} r="58" fill="#10161b" stroke="#5c666e" strokeWidth="5" />
        </>
      )}
    </svg>
  );
}

/** Extrude one SVG panel path into a slab centred on its own box. */
function extrudeSvgPanel(path: string, depthSvg: number, scale: number): THREE.ExtrudeGeometry | null {
  const source = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 3000 3500"><path d="${path.replace(/"/g, "&quot;")}"/></svg>`;
  const data = new SVGLoader().parse(source);
  const shapes = data.paths.flatMap((svgPath) => SVGLoader.createShapes(svgPath));
  if (!shapes.length) return null;
  const geometry = new THREE.ExtrudeGeometry(shapes, {
    depth: Math.max(depthSvg, 1),
    bevelEnabled: false,
    curveSegments: 24,
  });
  // SVG's Y axis points down. A 180 degree rotation about X flips Y into place and keeps the
  // triangle winding positive; a negative Y scale would reverse it and cull the near cap.
  geometry.rotateX(Math.PI);
  geometry.computeBoundingBox();
  const box = geometry.boundingBox!;
  const centre = box.getCenter(new THREE.Vector3());
  geometry.translate(-centre.x, -centre.y, -centre.z);
  geometry.scale(scale, scale, scale);
  geometry.computeBoundingBox();
  return geometry;
}

/** The source mockup's case gradient, baked into vertex colours so the flat body keeps its colour. */
function applyCaseGradient(
  geometry: THREE.BufferGeometry,
  stops: readonly { at: number; color: string }[],
): void {
  geometry.computeBoundingBox();
  const bounds = geometry.boundingBox!;
  const positions = geometry.getAttribute("position");
  const spanX = Math.max(bounds.max.x - bounds.min.x, 1e-6);
  const spanY = Math.max(bounds.max.y - bounds.min.y, 1e-6);
  const toLinear = (value: number) => (value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4);
  const parsed = stops.map((stop) => ({
    at: stop.at,
    rgb: [
      parseInt(stop.color.slice(1, 3), 16) / 255,
      parseInt(stop.color.slice(3, 5), 16) / 255,
      parseInt(stop.color.slice(5, 7), 16) / 255,
    ],
  }));
  const colours = new Float32Array(positions.count * 3);
  for (let index = 0; index < positions.count; index += 1) {
    const t = Math.min(
      1,
      Math.max(0, ((positions.getX(index) - bounds.min.x) / spanX + (positions.getY(index) - bounds.min.y) / spanY) / 2),
    );
    const upper = parsed.find((stop) => stop.at >= t) ?? parsed[parsed.length - 1];
    const lower = [...parsed].reverse().find((stop) => stop.at <= t) ?? parsed[0];
    const span = upper.at - lower.at || 1;
    const mix = (t - lower.at) / span;
    for (let channel = 0; channel < 3; channel += 1) {
      const value = lower.rgb[channel] + (upper.rgb[channel] - lower.rgb[channel]) * mix;
      colours[index * 3 + channel] = toLinear(value);
    }
  }
  geometry.setAttribute("color", new THREE.BufferAttribute(colours, 3));
}

function panelMaterial(
  config: EditorMockupDefinition,
  garmentColor: string,
  geometry: THREE.BufferGeometry,
): THREE.Material {
  if (config.caseGradient?.length) {
    applyCaseGradient(geometry, config.caseGradient);
    return new THREE.MeshBasicMaterial({ vertexColors: true });
  }
  return new THREE.MeshStandardMaterial({ color: garmentColor, roughness: 0.82, metalness: 0.02 });
}

/** The phone's raised camera module, placed from the panel's own SVG coordinates. */
function addPhoneCameraModule(group: THREE.Group, bounds: MockupPanelBounds, layout: SvgModelPanelLayout): void {
  const scale = layout.scale;
  const centreX = bounds.x + bounds.width / 2;
  const centreY = bounds.y + bounds.height / 2;
  const bumpWidth = 360 * scale;
  const bumpDepth = 42 * scale;
  const bumpZ = layout.depth / 2 + bumpDepth / 2;
  const bump = new THREE.Mesh(
    new RoundedBoxGeometry(bumpWidth, bumpWidth, bumpDepth, 4, 74 * scale),
    new THREE.MeshStandardMaterial({ color: "#23282d", roughness: 0.5, metalness: 0.08 }),
  );
  // The geometry was rotated 180 degrees about X, so SVG y maps to -y in model space.
  bump.position.set((1962 - centreX) * scale, -(972 - centreY) * scale, bumpZ);
  bump.castShadow = true;
  group.add(bump);
  const lensMaterial = new THREE.MeshStandardMaterial({ color: "#10161b", roughness: 0.35, metalness: 0.2 });
  for (const [lensX, lensY] of [[1872, 882], [1872, 1062], [2052, 882]] as const) {
    const lens = new THREE.Mesh(new THREE.CylinderGeometry(58 * scale, 58 * scale, 10 * scale, 32), lensMaterial);
    lens.rotation.x = Math.PI / 2;
    lens.position.set((lensX - centreX) * scale, -(lensY - centreY) * scale, bumpZ + bumpDepth / 2 + 3 * scale);
    group.add(lens);
  }
  const flash = new THREE.Mesh(
    new THREE.CylinderGeometry(26 * scale, 26 * scale, 8 * scale, 24),
    new THREE.MeshStandardMaterial({ color: "#e8ecef", roughness: 0.3 }),
  );
  flash.rotation.x = Math.PI / 2;
  flash.position.set((2052 - centreX) * scale, -(1062 - centreY) * scale, bumpZ + bumpDepth / 2 + 2 * scale);
  group.add(flash);
}

/**
 * The 3D mockup is the SVG mockup's own panel paths extruded into a garment. Every panel becomes
 * a slab at its place in the assembled product, and every placement is a textured plane on its
 * panel's face, positioned with the same SVG frame the 2D mockup draws. Nothing is projected
 * through the mesh, so artwork cannot miss a surface or drift from where the SVG put it.
 */
function frameArtworkPlane(plane: THREE.Mesh, placement: SvgModelPlacement) {
  plane.geometry.dispose();
  plane.geometry = new THREE.PlaneGeometry(placement.width, placement.height);
  plane.position.set(placement.position.x, placement.position.y, placement.position.z);
  plane.rotation.z = -(placement.rotation * Math.PI) / 180;
}

function disposeArtworkPlane(plane: THREE.Mesh) {
  plane.parent?.remove(plane);
  plane.geometry.dispose();
  const material = plane.material as THREE.MeshBasicMaterial;
  material.map?.dispose();
  material.dispose();
}

function SvgPathGarmentSurface({ rotation, config, onError, placements, garmentColor = SVG_MOCKUP_COLOR }: { rotation: number; config: EditorMockupDefinition; onError: () => void; placements: MockupArtworkPlacement[]; garmentColor?: string }) {
  const hostRef = useRef<HTMLDivElement>(null);
  const viewRef = useRef({ rotation });
  const placementsRef = useRef(placements);
  const garmentRef = useRef<THREE.Group | null>(null);
  const assemblyRef = useRef<SvgModelAssembly | null>(null);
  const artworkGenerationRef = useRef(0);
  const onErrorRef = useRef(onError);
  useEffect(() => {
    viewRef.current = { rotation };
  }, [rotation]);
  useEffect(() => {
    onErrorRef.current = onError;
  }, [onError]);
  useEffect(() => {
    placementsRef.current = placements;
  }, [placements]);

  const rebuildArtwork = useCallback((nextPlacements: MockupArtworkPlacement[]) => {
    const garment = garmentRef.current;
    const assembly = assemblyRef.current;
    if (!garment || !assembly) return;
    const generation = artworkGenerationRef.current + 1;
    artworkGenerationRef.current = generation;
    // A plane may be re-framed on every drag frame. Reusing it keeps the print on screen instead
    // of blanking it while a new texture rasterises.
    const wanted = new Map(nextPlacements.map((placement) => [`svg-artwork-${placement.id}`, `svg-panel-${placement.panel}`]));
    const stale: THREE.Mesh[] = [];
    garment.traverse((object) => {
      if (!(object instanceof THREE.Mesh) || !object.name.startsWith("svg-artwork-")) return;
      if (wanted.get(object.name) !== object.parent?.name) stale.push(object);
    });
    stale.forEach(disposeArtworkPlane);

    const loader = new THREE.TextureLoader();
    nextPlacements.forEach((placement) => {
      const layout = assembly.panels[placement.panel];
      const panel = config.panels[placement.panel];
      const group = garment.getObjectByName(`svg-panel-${placement.panel}`);
      if (!layout || !panel || !group || !placement.artworkSvg) return;
      const artwork = mockupPrintAreaFor(config, placement.panel)?.artwork ?? panel.artwork;
      const frame = mockupPlacementFrame(placement, artwork);
      const modelPlacement = svgModelPlacementFor(panel.bounds, frame, layout);
      const artworkKey = `${placement.bounds.width}x${placement.bounds.height}|${placement.artworkSvg}`;
      const name = `svg-artwork-${placement.id}`;
      const existing = group.children.find((child): child is THREE.Mesh => child instanceof THREE.Mesh && child.name === name);
      if (existing && existing.userData.artworkKey === artworkKey) {
        frameArtworkPlane(existing, modelPlacement);
        return;
      }
      // A texture is an SVG loaded as an image, and the browser refuses external resources inside
      // one, so a photo referenced by URL is embedded first.
      void (async () => {
        const inlined = await inlineArtworkImages(placement.artworkSvg);
        if (artworkGenerationRef.current !== generation) return;
        const documentSvg = artworkTextureDocument(inlined, placement.bounds);
        loader.load(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(documentSvg)}`, (texture) => {
          if (artworkGenerationRef.current !== generation) {
            texture.dispose();
            return;
          }
          texture.colorSpace = THREE.SRGBColorSpace;
          texture.anisotropy = 8;
          // The face is flat and head-on: mipmaps only soften the downscaled text.
          texture.generateMipmaps = false;
          texture.minFilter = THREE.LinearFilter;
          texture.needsUpdate = true;
          const current = group.children.find((child): child is THREE.Mesh => child instanceof THREE.Mesh && child.name === name);
          if (current) disposeArtworkPlane(current);
          const material = new THREE.MeshBasicMaterial({ map: texture, transparent: true, depthWrite: false, side: THREE.FrontSide });
          const plane = new THREE.Mesh(new THREE.PlaneGeometry(modelPlacement.width, modelPlacement.height), material);
          plane.name = name;
          plane.userData.artworkKey = artworkKey;
          frameArtworkPlane(plane, modelPlacement);
          plane.renderOrder = 2;
          group.add(plane);
        });
      })();
    });
  }, [config]);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    let disposed = false;
    const scene = new THREE.Scene();
    scene.background = new THREE.Color("#f7f8fa");
    const camera = new THREE.PerspectiveCamera(28, 1, 0.01, 100);
    camera.position.set(0, 0, 3.2);
    camera.lookAt(0, 0, 0);
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    host.appendChild(renderer.domElement);
    renderer.domElement.setAttribute("aria-label", `Interactive 3D ${config.label.replace(" SVG mockup", "")}`);

    scene.add(new THREE.HemisphereLight(0xffffff, 0x88919a, 2.2));
    const key = new THREE.DirectionalLight(0xffffff, 3.4);
    key.position.set(2.5, 3.5, 4);
    key.castShadow = true;
    scene.add(key);
    const fill = new THREE.DirectionalLight(0xdbe8ff, 1.4);
    fill.position.set(-3, 1, 2);
    scene.add(fill);

    const garment = new THREE.Group();
    garment.rotation.order = "YXZ";
    scene.add(garment);
    let sphere: THREE.Sphere | null = null;
    const fitCameraToGarment = () => {
      if (!sphere) return;
      const verticalFov = THREE.MathUtils.degToRad(camera.fov);
      const horizontalFov = 2 * Math.atan(Math.tan(verticalFov / 2) * Math.max(camera.aspect, 0.01));
      const fitDistance = Math.max(
        sphere.radius / Math.sin(verticalFov / 2),
        sphere.radius / Math.sin(horizontalFov / 2),
      ) * config.fitMargin;
      camera.position.set(sphere.center.x, sphere.center.y, sphere.center.z + Math.max(fitDistance, 2.2));
      camera.lookAt(sphere.center);
    };
    const resize = () => {
      if (!host) return;
      const rect = host.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      renderer.setSize(rect.width, rect.height, false);
      camera.aspect = rect.width / rect.height;
      camera.updateProjectionMatrix();
      fitCameraToGarment();
    };
    const observer = new ResizeObserver(resize);
    observer.observe(host);
    resize();

    const assembly = buildSvgModelAssembly(config);
    assemblyRef.current = assembly;
    let built = 0;
    for (const panelId of Object.keys(assembly.panels) as MockupPanelId[]) {
      const layout = assembly.panels[panelId];
      const panel = config.panels[panelId];
      if (!layout || !panel) continue;
      const geometry = extrudeSvgPanel(panel.path, layout.depth / layout.scale, layout.scale);
      if (!geometry) continue;
      const mesh = new THREE.Mesh(geometry, panelMaterial(config, garmentColor, geometry));
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      const group = new THREE.Group();
      group.name = `svg-panel-${panelId}`;
      group.position.set(layout.position.x, layout.position.y, layout.position.z);
      group.rotation.y = layout.facing;
      group.add(mesh);
      if (config.product === "Phone" && panelId === config.defaultPanel) {
        addPhoneCameraModule(group, panel.bounds, layout);
      }
      garment.add(group);
      built += 1;
    }
    if (!built) {
      onErrorRef.current();
      return;
    }
    garmentRef.current = garment;
    garment.updateMatrixWorld(true);
    sphere = new THREE.Box3().setFromObject(garment).getBoundingSphere(new THREE.Sphere());
    fitCameraToGarment();
    rebuildArtwork(placementsRef.current);

    let frame = 0;
    const animate = () => {
      if (disposed) return;
      garment.rotation.y = THREE.MathUtils.degToRad(viewRef.current.rotation);
      renderer.render(scene, camera);
      frame = requestAnimationFrame(animate);
    };
    animate();

    return () => {
      disposed = true;
      cancelAnimationFrame(frame);
      observer.disconnect();
      renderer.dispose();
      garment.traverse((object) => {
        if (!(object instanceof THREE.Mesh)) return;
        object.geometry.dispose();
        const materials = Array.isArray(object.material) ? object.material : [object.material];
        materials.forEach((material) => {
          (material as THREE.Material & { map?: THREE.Texture | null }).map?.dispose();
          material.dispose();
        });
      });
      renderer.domElement.remove();
      garmentRef.current = null;
      assemblyRef.current = null;
      artworkGenerationRef.current += 1;
    };
  }, [config, garmentColor, rebuildArtwork]);

  useEffect(() => {
    rebuildArtwork(placements);
  }, [placements, rebuildArtwork]);

  return <div ref={hostRef} className="absolute inset-0" data-editor-svg-model-viewer="true" />;
}

/** Small in-card handle: circular yaw arrows. */
function EditorRotate3DIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
      <path d="M4.5 12a7.5 7.5 0 0 1 12.8-5.3" />
      <path d="M17.3 3.2v3.5h-3.5" />
      <path d="M19.5 12a7.5 7.5 0 0 1-12.8 5.3" />
      <path d="M6.7 20.8v-3.5h3.5" />
    </svg>
  );
}

function ThreeDPreview({ rotation, config, onModelError, placements }: { rotation: number; config: EditorMockupDefinition; onModelError: () => void; placements: MockupArtworkPlacement[] }) {
  return (
    <div className="absolute inset-2 overflow-hidden rounded-lg border border-slate-200 bg-[#f7f8fa]" data-editor-mockup-3d-surface="true" data-editor-mockup-panel-source={Object.keys(config.panels).join(",")}>
      <SvgPathGarmentSurface rotation={rotation} config={config} onError={onModelError} placements={placements} garmentColor={config.modelColor} />
    </div>
  );
}

/** Compact product-page viewer that reuses the same real GLB garment as the Editor. */
const PRODUCT_SIZE_SCALE: Record<string, number> = { XS: 0.94, S: 0.97, M: 1, L: 1.03, XL: 1.06, XXL: 1.09 };

function ProductRotation3DIcon() {
  return (
    <svg data-product-3d-rotation-icon aria-hidden="true" viewBox="0 0 32 32" className="h-5 w-5 shrink-0" fill="none" stroke="currentColor" strokeWidth="1.55" strokeLinecap="round" strokeLinejoin="round">
      <path d="M16 10 21 13.1 16 16.2 11 13.1 16 10Z" />
      <path d="M11 13.1v5.8l5 3.1 5-3.1v-5.8M16 16.2V22" />
      <path d="M5 12.2c3-7.1 19-7.1 22 0" />
      <path d="m23.9 9.2 3.1 3-4.3.5" />
      <path d="M27 19.8c-3 7.1-19 7.1-22 0" />
      <path d="m8.1 22.8-3.1-3 4.3-.5" />
      <path d="M12.2 5c-7.1 3-7.1 19 0 22" />
      <path d="m9.2 23.9 3 3 .5-4.3" />
      <path d="M19.8 27c7.1-3 7.1-19 0-22" />
      <path d="m22.8 8.1-3-3-.5 4.3" />
    </svg>
  );
}

export function Product3DMockup({ garmentColor = SVG_MOCKUP_COLOR, garmentSize, artworkSvg, backArtworkSvg, showControls = true, showRotationControl = false, scaleMultiplier = 1 }: { garmentColor?: string; garmentSize?: string; artworkSvg?: string; backArtworkSvg?: string; showControls?: boolean; showRotationControl?: boolean; scaleMultiplier?: number }) {
  const [rotation, setRotation] = useState(18);
  const [zoom, setZoom] = useState(1);
  const [modelFailed, setModelFailed] = useState(false);
  const rotationDragRef = useRef<RotationDrag | null>(null);
  const handleModelError = useCallback(() => setModelFailed(true), []);
  const sizeScale = PRODUCT_SIZE_SCALE[(garmentSize ?? "").toUpperCase()] ?? 1;

  function startRotationDrag(event: ReactPointerEvent<HTMLDivElement>) {
    if (event.button !== 0 || !event.isPrimary) return;
    event.preventDefault();
    event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
    rotationDragRef.current = { pointerId: event.pointerId, startX: event.clientX, startY: event.clientY, startRotation: rotation };
  }
  function moveRotationDrag(event: ReactPointerEvent<HTMLDivElement>) {
    const drag = rotationDragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    event.preventDefault();
    event.stopPropagation();
    const degrees = drag.startRotation + (event.clientX - drag.startX) * 1.2;
    setRotation(((degrees % 360) + 360) % 360);
  }
  function endRotationDrag(event: ReactPointerEvent<HTMLDivElement>) {
    if (rotationDragRef.current?.pointerId === event.pointerId) rotationDragRef.current = null;
  }
  // A new array on every render makes the surface tear down and reload every artwork texture,
  // so a rotation drag would flash the print off and on.
  const placements = useMemo<MockupArtworkPlacement[]>(() => [
    ...(artworkSvg ? [{
      id: "product-design-front",
      layerId: "product-design-front",
      panel: "front-body" as const,
      offsetX: 0,
      offsetY: 0,
      scale: { x: 1, y: 1 },
      rotation: 0,
      bounds: { x: 0, y: 0, width: 1000, height: 1200 },
      artworkSvg,
    }] : []),
    ...(backArtworkSvg ? [{
      id: "product-design-back",
      layerId: "product-design-back",
      panel: "back-body" as const,
      offsetX: 0,
      offsetY: 0,
      scale: { x: 1, y: 1 },
      rotation: 0,
      bounds: { x: 0, y: 0, width: 1000, height: 1200 },
      artworkSvg: backArtworkSvg,
    }] : []),
  ], [artworkSvg, backArtworkSvg]);
  if (modelFailed) return <div data-product-3d-fallback className="flex h-full items-center justify-center text-[10px] text-text-muted">3D mockup unavailable</div>;
  return (
    <div className="relative h-full w-full overflow-hidden bg-[#f7f8fa]" data-product-3d-mockup="true" data-product-garment-size={garmentSize ?? "default"}>
      <div className="absolute inset-0 touch-none transition-transform duration-200" style={{ transform: `scale(${zoom * sizeScale * scaleMultiplier})`, transformOrigin: "center center" }}>
        <SvgPathGarmentSurface rotation={rotation} config={TSHIRT_MOCKUP} onError={handleModelError} placements={placements} garmentColor={garmentColor} />
      </div>
      {showControls ? (
        <div className="absolute inset-x-3 bottom-2 z-10 flex items-center gap-2 rounded-full bg-white/85 px-2 py-1 text-[9px] text-text-secondary shadow-sm backdrop-blur">
          <span>3D</span>
          <span data-product-selected-size className="shrink-0">Size {garmentSize ?? "—"}</span>
          <input aria-label="Product 3D mockup rotation" type="range" min={0} max={360} step={1} value={rotation} onChange={(event) => setRotation(Number(event.target.value))} className="min-w-0 flex-1 accent-emerald-500" />
          <span className="w-7 text-right tabular-nums">{Math.round(rotation)}°</span>
          <label className="flex items-center gap-1 border-l border-border/60 pl-2" title="Zoom product mockup">
            <span>+</span>
            <input aria-label="Product 3D mockup zoom" type="range" min={1} max={1.8} step={0.05} value={zoom} onChange={(event) => setZoom(Number(event.target.value))} className="w-14 accent-emerald-500" />
          </label>
        </div>
      ) : null}
      {showRotationControl ? (
        <>
          <div
            className="absolute bottom-3 left-1/2 z-10 flex h-9 w-9 -translate-x-1/2 cursor-grab touch-none items-center justify-center rounded-full bg-white/95 text-text-primary shadow-md ring-1 ring-border/70 backdrop-blur active:cursor-grabbing [@media(pointer:coarse)]:h-11 [@media(pointer:coarse)]:w-11"
            onPointerDown={startRotationDrag}
            onPointerMove={moveRotationDrag}
            onPointerUp={endRotationDrag}
            onPointerCancel={endRotationDrag}
            onLostPointerCapture={endRotationDrag}
            aria-hidden="true"
            data-product-3d-rotation-icon="true"
            title="Drag to rotate left/right"
          >
            <ProductRotation3DIcon />
          </div>
          <div className="sr-only">
            <label>Product 3D mockup rotation<input aria-label="Product 3D mockup rotation" type="range" min={0} max={360} step={1} value={rotation} onChange={(event) => setRotation(Number(event.target.value))} /></label>
          </div>
        </>
      ) : null}
    </div>
  );
}

export default function EditorMockupPreview({ mode = "2d", product = "T-Shirt", placements = [], showGrid = false, selectedPlacementId = null, onPlacementPointerDown, onPlacementPointerMove, onPlacementPointerUp }: { mode?: "2d" | "3d"; product?: EditorProduct; placements?: MockupArtworkPlacement[]; showGrid?: boolean; selectedPlacementId?: string | null; onPlacementPointerDown?: PlacementPointerHandler; onPlacementPointerMove?: PlacementPointerHandler; onPlacementPointerUp?: PlacementPointerHandler }) {
  const show3D = mode === "3d";
  const config = editorMockupFor(product);
  const [svgReading, setSvgReading] = useState<SvgMockupReading | null>(null);
  useEffect(() => {
    let cancelled = false;
    if (!config.svgUrl) return;
    // A public R2 object is readable as an image but not always CORS-readable as text; the app's
    // allow-listed proxy returns the same SVG bytes on this origin.
    const url = /^https?:/i.test(config.svgUrl)
      ? `/api/image-proxy?url=${encodeURIComponent(config.svgUrl)}`
      : config.svgUrl;
    fetch(url)
      .then((response) => (response.ok ? response.text() : Promise.reject(new Error(String(response.status)))))
      .then((text) => parseSvgMockup(text))
      .then((reading) => { if (!cancelled) setSvgReading(reading); })
      .catch(() => { if (!cancelled) setSvgReading(null); });
    return () => { cancelled = true; };
  }, [config.svgUrl]);
  const effectiveConfig = useMemo<EditorMockupDefinition>(
    () => mergeSvgMockupConfig(config, svgReading),
    [config, svgReading],
  );
  const [rotation, setRotation] = useState(0);
  const [modelFailed, setModelFailed] = useState(false);
  const rotationDragRef = useRef<RotationDrag | null>(null);
  const handleModelError = useCallback(() => setModelFailed(true), []);

  function startRotationDrag(event: ReactPointerEvent<HTMLDivElement>) {
    if (event.button !== 0 || !event.isPrimary) return;
    event.preventDefault();
    event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
    rotationDragRef.current = { pointerId: event.pointerId, startX: event.clientX, startY: event.clientY, startRotation: rotation };
  }
  function moveRotationDrag(event: ReactPointerEvent<HTMLDivElement>) {
    const drag = rotationDragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    event.preventDefault();
    event.stopPropagation();
    const degrees = drag.startRotation + (event.clientX - drag.startX) * 1.2;
    setRotation(((degrees % 360) + 360) % 360);
  }
  function endRotationDrag(event: ReactPointerEvent<HTMLDivElement>) {
    if (rotationDragRef.current?.pointerId === event.pointerId) rotationDragRef.current = null;
  }

  return (
    <div data-editor-mockup-preview="true" className="w-full">
      <div className="mb-1.5 flex items-center justify-between px-1 text-[10px] text-text-secondary">
        <span>{show3D ? (modelFailed ? "3D Mockup · SVG fallback" : "3D Mockup · SVG paths") : config.label}</span>
        {show3D && <span aria-live="polite">↔ {Math.round(rotation)}°</span>}
      </div>
      <div className="relative overflow-visible">
        <div className={`relative ${show3D ? "aspect-[5/6]" : "aspect-square"} w-full overflow-hidden rounded-lg border border-border bg-white shadow-sm`} data-editor-mockup-view={show3D ? "3d" : "svg"} data-editor-mockup-product={product}>
          {show3D && !modelFailed ? (
            <div className="absolute inset-0 cursor-grab touch-none active:cursor-grabbing" onPointerDown={startRotationDrag} onPointerMove={moveRotationDrag} onPointerUp={endRotationDrag} onPointerCancel={endRotationDrag} onLostPointerCapture={endRotationDrag} data-editor-mockup-interactive="true">
              <ThreeDPreview rotation={rotation} config={effectiveConfig} onModelError={handleModelError} placements={placements} />
            </div>
          ) : show3D ? (
            <div className="absolute inset-2 flex items-center justify-center [perspective:900px]" data-editor-mockup-interactive="true">
              <div className="relative h-[94%] w-[92%] [transform-style:preserve-3d]" style={{ transform: `rotateX(-7deg) rotateY(${rotation}deg)` }} data-editor-mockup-3d-surface="fallback" data-editor-mockup-panel-source={SOURCE_PANEL_IDS.join(",")}>
                <div className="absolute inset-0 overflow-hidden rounded-[18%] border border-white/60 bg-[#c7cdd1] shadow-[0_28px_38px_rgba(38,48,57,0.3)] [backface-visibility:hidden] [transform:translateZ(10px)]">{product === "Phone" ? <PhoneFace face="front" /> : <TShirtFace face="front" />}</div>
                <div className="absolute inset-0 overflow-hidden rounded-[18%] border border-white/50 bg-[#b8c0c5] shadow-[0_28px_38px_rgba(38,48,57,0.22)] [backface-visibility:hidden] [transform:rotateY(180deg) translateZ(10px)]">{product === "Phone" ? <PhoneFace face="back" /> : <TShirtFace face="back" />}</div>
              </div>
            </div>
          ) : (
            <div className="absolute inset-2 overflow-hidden rounded-md" data-editor-mockup-2d="true"><MockupSvgSurface placements={placements} config={effectiveConfig} showGrid={showGrid} selectedPlacementId={selectedPlacementId} onPlacementPointerDown={onPlacementPointerDown} onPlacementPointerMove={onPlacementPointerMove} onPlacementPointerUp={onPlacementPointerUp} /></div>
          )}
          {show3D ? (
            <>
              <div
                className="absolute bottom-2 left-1/2 z-10 flex h-9 w-9 -translate-x-1/2 cursor-grab touch-none items-center justify-center rounded-full bg-white/95 text-text-primary shadow-md ring-1 ring-border/70 backdrop-blur active:cursor-grabbing [@media(pointer:coarse)]:h-11 [@media(pointer:coarse)]:w-11"
                onPointerDown={startRotationDrag}
                onPointerMove={moveRotationDrag}
                onPointerUp={endRotationDrag}
                onPointerCancel={endRotationDrag}
                onLostPointerCapture={endRotationDrag}
                aria-hidden="true"
                data-editor-mockup-rotate-icon="true"
                title="Drag to rotate left/right"
              >
                <EditorRotate3DIcon />
              </div>
              <div className="sr-only">
                <label>3D mockup rotation<input aria-label="3D mockup rotation" type="range" min={0} max={360} step={1} value={rotation} onChange={(event) => setRotation(Number(event.target.value))} /></label>
              </div>
            </>
          ) : null}
        </div>
      </div>
    </div>
  );
}
