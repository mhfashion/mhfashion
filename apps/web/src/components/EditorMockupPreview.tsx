"use client";

import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { DecalGeometry } from "three/examples/jsm/geometries/DecalGeometry.js";
import { SVGLoader } from "three/examples/jsm/loaders/SVGLoader.js";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { useCallback, useEffect, useId, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import type { DesignMockupPlacement } from "@/lib/design-draft";
import { mockupPlacementFrame, mockupPlacementOuterTransform } from "@/lib/mockup-transform";
import type { EditorProduct } from "@/lib/editor-product";
import { BAG_MOCKUP, PHONE_MOCKUP, liveMockupPanel, mockupPrintAreaFor, printAreaFromArtwork, svgPanelModelPlacement, type EditorMockupDefinition, type EditorMockupPanel, type MockupPanelId, type MockupPanelTransform } from "@/lib/editor-mockups";
import type { SvgMockupPrintArea } from "@/lib/svg-mockup";
import { useEditorMockupConfig } from "@/lib/use-editor-mockup";
import { resolveAssetPack } from "@/lib/asset-pack";
import { designLayersHaveArtwork } from "@/lib/design-draft";
import { SVG_GARMENT_TARGET_HEIGHT, bodyPlacement, buildSvgGarment, sleevePlacement, type SvgGarmentAssembly } from "@/lib/svg-garment";
import { createFabricNormalMap } from "@/lib/fabric-normal-map";
import GarmentRealisticLayer from "@/components/GarmentRealisticLayer";
import EditorArtworkLayers from "@/components/EditorArtworkLayers";
import type { EditorArtworkLayer } from "@/lib/editor-layers";
import type { GarmentComponent } from "@/lib/garment-appearance";
import { glbModelPath } from "@/lib/glb-models";
import {
  artworkTextureDocument,
  buildGlbPanelRegions,
  canonicalizeModel,
  inlineArtworkImages,
  MOCKUP_PANEL_BOUNDS,
  printAreaAlphaDocument,
  printPanelForMeshName,
  printPlaneFromGeometry,
  projectPlacementToPrintPlane,
  projectSvgPlacementToGlb,
  type Bounds2,
  type GlbPanelRegion,
  type GlbPanelRegions,
  type GlbPrintPlaneGeometry,
  type MeshGeometryData,
} from "@/lib/glb-panel-mapping";

/**
 * The live design, as the print canvas holds it. The 2D mockup draws these layers instead of
 * asking the user to drop a copy first, and the Move tool picks and drags them through the same
 * transforms the canvas uses, so the two surfaces can never disagree.
 */
export type MockupLiveArtwork = {
  panel: MockupPanelId;
  artwork: MockupPanelTransform;
  layers: EditorArtworkLayer[];
  offsets: Record<string, { x: number; y: number }>;
  scales: Record<string, { x: number; y: number }>;
  origins: Record<string, { x: number; y: number }>;
  rotations: Record<string, number>;
  selection: { x: number; y: number; width: number; height: number } | null;
};

export const EDITOR_TSHIRT_MOCKUP_SVG_URL = "https://pub-0ad8fb6584684739bddd9da2801df422.r2.dev/mockups/tshirt/oversized/v1/2d/pattern.svg";
export const EDITOR_TSHIRT_MOCKUP_SVG_FALLBACK = "/editor/mockups/2d/tshirtpatten.svg";
export const EDITOR_TSHIRT_MODEL_URL = "https://pub-0ad8fb6584684739bddd9da2801df422.r2.dev/mockups/tshirt/oversized/v1/3d/garment.glb";
export const EDITOR_TSHIRT_MODEL_FALLBACK = glbModelPath("mh-fashion/t-shirt/crew-neck");

const SOURCE_PANEL_IDS = ["front-body", "back-body", "left-sleeve", "right-sleeve"] as const;
/** The editor card fills more of its frame than the product page, which already scales its canvas. */
const EDITOR_FIT_MARGIN = 0.80;
// The supplied cutting SVG uses this colour for all four source panels (.st0).
const SVG_MOCKUP_COLOR = "#ED1E24";
/** The scene colour behind a garment; a caller may pass the theme's surface instead. */
const DEFAULT_MOCKUP_BACKDROP = "#f7f8fa";
// Elements that actually paint. A layer group with no artwork serializes as nested empty <g>s.
const ARTWORK_ELEMENT = /<(?:path|circle|ellipse|rect|line|polyline|polygon|image|text|tspan|use|foreignObject)\b/i;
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
  modelUrl: EDITOR_TSHIRT_MODEL_URL,
  modelFallback: EDITOR_TSHIRT_MODEL_FALLBACK,
  modelColor: SVG_MOCKUP_COLOR,
  fitMargin: EDITOR_FIT_MARGIN,
};

export const EDITOR_MOCKUPS: Record<EditorProduct, EditorMockupDefinition> = {
  "T-Shirt": TSHIRT_MOCKUP,
  Phone: PHONE_MOCKUP,
  Bag: BAG_MOCKUP,
};

const PACKED_MOCKUPS = new Map<string, EditorMockupDefinition>();

export function editorMockupFor(product: EditorProduct, variant?: string | null): EditorMockupDefinition {
  const key = `${product}|${variant ?? ""}`;
  const cached = PACKED_MOCKUPS.get(key);
  if (cached) return cached;
  const base = EDITOR_MOCKUPS[product] ?? TSHIRT_MOCKUP;
  // One resolver decides the three files (R2 pack → shipped shelf → SVG-extruded), so the 2D card,
  // the 3D card and the product page cannot disagree about which GLB or print-area SVG a product wears.
  const resolved = resolveAssetPack({
    product,
    variant,
    builtin: { mockupUrl: base.svgUrl, modelUrl: base.modelUrl ?? null, modelFallback: base.modelFallback ?? null },
  });
  const next: EditorMockupDefinition = {
    ...base,
    svgUrl: resolved.mockup.url ?? base.svgUrl,
    modelUrl: resolved.glb.url ?? undefined,
    modelFallback: resolved.glb.fallback ?? base.modelFallback,
    sampleDesignUrl: resolved.designSvgUrl ?? base.sampleDesignUrl,
  };
  PACKED_MOCKUPS.set(key, next);
  return next;
}

type RotationDrag = { pointerId: number; startX: number; startY: number; startRotation: number };
type ShirtFace = "front" | "back";
export type { MockupPanelId };
export type MockupArtworkBounds = { x: number; y: number; width: number; height: number };
export type MockupArtworkPlacement = DesignMockupPlacement & { artworkSvg: string };

type PlacementPointerHandler = (event: ReactPointerEvent<SVGElement>) => void;

function MockupSvgSurface({ placements, config, showGrid, selectedPlacementId, onPlacementPointerDown, onPlacementPointerMove, onPlacementPointerUp, live, sampleDesignUrl }: { placements: MockupArtworkPlacement[]; config: EditorMockupDefinition; showGrid?: boolean; selectedPlacementId?: string | null; onPlacementPointerDown?: PlacementPointerHandler; onPlacementPointerMove?: PlacementPointerHandler; onPlacementPointerUp?: PlacementPointerHandler; live?: MockupLiveArtwork | null; sampleDesignUrl?: string }) {
  const product = config.product;
  const panels = Object.keys(config.panels) as MockupPanelId[];
  const view = config.viewBox ?? { x: 0, y: 0, width: 3000, height: 3500 };
  const svgRef = useRef<SVGSVGElement>(null);
  const sampleMaskId = `editor-mockup-sample-${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;
  const [unitScale, setUnitScale] = useState(1);
  // Fabric shading is derived from the SVG's own panel paths; nothing is redrawn.
  const realisticComponents = useMemo<GarmentComponent[]>(() => {
    if (product !== "T-Shirt") return [];
    return (Object.entries(config.panels) as [MockupPanelId, EditorMockupPanel][]).map(([id, panel]) => ({
      id,
      path: panel.path,
      role: id.includes("sleeve") ? "sleeve" : "body",
      bounds: panel.bounds,
    }));
  }, [product, config]);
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
      {config.hideSourceImage ? null : (
        <image
          href={config.svgUrl}
          onError={(event) => event.currentTarget.setAttribute("href", config.svgFallback)}
          x={view.x} y={view.y} width={view.width} height={view.height} preserveAspectRatio="xMidYMid meet"
        />
      )}
      {config.hideSourceImage && (
        <>
          <defs>
            <linearGradient id={`${sampleMaskId}-case`} x1="0" y1="0" x2="1" y2="1">
              {(config.caseGradient ?? [{ at: 0, color: config.modelColor }, { at: 1, color: config.modelColor }]).map((stop) => (
                <stop key={stop.at} offset={stop.at} stopColor={stop.color} />
              ))}
            </linearGradient>
          </defs>
          {panels.map((panel) => (
            <path key={`case-${panel}`} d={config.panels[panel]!.path} fill={`url(#${sampleMaskId}-case)`} stroke="#7c8790" strokeWidth={1.5} strokeLinejoin="round" vectorEffect="non-scaling-stroke" data-editor-mockup-case={panel} />
          ))}
        </>
      )}
      {sampleDesignUrl && config.printAreas?.[0] && (
        <g data-editor-mockup-sample-design="true">
          {/* A mask, not a clip: placed artwork must stay visible past the print area, and this
              component is checked for exactly that. The sample design is the shop's print file. */}
          <defs>
            <mask id={sampleMaskId} maskUnits="userSpaceOnUse" x={config.printAreas[0].bounds.x} y={config.printAreas[0].bounds.y} width={config.printAreas[0].bounds.width} height={config.printAreas[0].bounds.height}>
              <path d={config.printAreas[0].path} fill="#ffffff" />
            </mask>
          </defs>
          <image
            href={sampleDesignUrl}
            x={config.printAreas[0].bounds.x}
            y={config.printAreas[0].bounds.y}
            width={config.printAreas[0].bounds.width}
            height={config.printAreas[0].bounds.height}
            preserveAspectRatio="xMidYMid meet"
            mask={`url(#${sampleMaskId})`}
          />
        </g>
      )}
      {realisticComponents.length > 0 ? (
        <GarmentRealisticLayer components={realisticComponents} color={SVG_MOCKUP_COLOR} mode="overlay" />
      ) : null}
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
            {printArea && placements.some((placement) => placement.panel === panel) ? (
              <g data-editor-mockup-print-shading="true">
                <GarmentRealisticLayer components={realisticComponents} color={SVG_MOCKUP_COLOR} mode="overlay" realism={0.5} contactShadow={false} printAreaPath={printArea.path} />
              </g>
            ) : null}
            {live && live.panel === panel && (
              <g data-editor-mockup-live-artwork={panel} transform={`translate(${live.artwork.x} ${live.artwork.y}) scale(${live.artwork.scaleX} ${live.artwork.scaleY})`} pointerEvents="none">
                <EditorArtworkLayers layers={live.layers} layerOffsets={live.offsets} layerScales={live.scales} layerOrigins={live.origins} layerRotations={live.rotations} />
                {live.selection && (
                  <rect data-editor-mockup-live-selection="true" x={live.selection.x} y={live.selection.y} width={live.selection.width} height={live.selection.height} fill="none" stroke="#4c9dff" strokeWidth="1.5" strokeDasharray="7 5" vectorEffect="non-scaling-stroke" />
                )}
              </g>
            )}
            {/* The guide is a hint on the garment; on a print-area file the whole surface prints and
                an outline over the shop's own artwork is noise. Its stroke is sized from the viewBox,
                so the phone's 67-unit mockup gets a hairline instead of an 8-unit band. */}
            {printArea && !config.hideSourceImage && (
              <path
                d={printArea.path}
                fill="none"
                stroke="#f59e0b"
                strokeOpacity="0.75"
                strokeWidth={Math.max(0.5, view.width * 0.006)}
                strokeDasharray={`${Math.max(3, view.width * 0.018)} ${Math.max(2, view.width * 0.012)}`}
                pointerEvents="none"
                data-editor-mockup-print-area={printArea.id}
              />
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

function collectMeshGeometry(meshes: THREE.Mesh[], relativeTo: THREE.Object3D): MeshGeometryData {
  relativeTo.updateMatrixWorld(true);
  const inverse = new THREE.Matrix4().copy(relativeTo.matrixWorld).invert();
  const positions: number[] = [];
  const normals: number[] = [];
  const indices: number[] = [];
  const point = new THREE.Vector3();
  const vector = new THREE.Vector3();
  for (const mesh of meshes) {
    mesh.updateWorldMatrix(true, false);
    const toLocal = new THREE.Matrix4().copy(inverse).multiply(mesh.matrixWorld);
    const normalMatrix = new THREE.Matrix3().getNormalMatrix(toLocal);
    const geometry = mesh.geometry;
    const position = geometry.getAttribute("position");
    const normal = geometry.getAttribute("normal");
    const base = positions.length / 3;
    for (let i = 0; i < position.count; i += 1) {
      point.fromBufferAttribute(position, i).applyMatrix4(toLocal);
      positions.push(point.x, point.y, point.z);
      if (normal) {
        vector.fromBufferAttribute(normal, i).applyMatrix3(normalMatrix).normalize();
        normals.push(vector.x, vector.y, vector.z);
      } else {
        normals.push(0, 0, 0);
      }
    }
    const index = geometry.getIndex();
    if (index) {
      for (let i = 0; i < index.count; i += 1) indices.push(base + index.getX(i));
    } else {
      for (let i = 0; i < position.count; i += 1) indices.push(base + i);
    }
  }
  return { positions, normals, indices };
}

let measuredPanelBounds: Record<MockupPanelId, Bounds2> | null = null;

/** Measure the real SVG path boxes once in the browser; fall back to the checked-in values. */
function measurePanelBounds(): Record<MockupPanelId, Bounds2> {
  if (measuredPanelBounds) return measuredPanelBounds;
  if (typeof document === "undefined") return MOCKUP_PANEL_BOUNDS;
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 3000 3500");
  svg.style.position = "absolute";
  svg.style.left = "-9999px";
  svg.style.width = "3000px";
  svg.style.height = "3500px";
  document.body.appendChild(svg);
  const bounds: Record<MockupPanelId, Bounds2> = { ...MOCKUP_PANEL_BOUNDS };
  try {
    for (const panel of Object.keys(PANEL_PATHS) as MockupPanelId[]) {
      const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
      path.setAttribute("d", PANEL_PATHS[panel]);
      svg.appendChild(path);
      const box = path.getBBox();
      if (box.width > 0 && box.height > 0) {
        bounds[panel] = { x: box.x, y: box.y, width: box.width, height: box.height };
      }
    }
  } finally {
    svg.remove();
  }
  measuredPanelBounds = bounds;
  return bounds;
}

function printAreaRegion(region: GlbPanelRegion, area: SvgMockupPrintArea): GlbPanelRegion {
  // The print layer is measured in the SVG's own viewBox; its position inside the body panel is
  // scale-invariant, so the garment sub-region is the same whatever canvas the shop used.
  const rel = area.relative ?? { x: 0, y: 0, width: 1, height: 1 };
  const horizontal = region.horizontal;
  const vertical = region.vertical;
  return {
    ...region,
    horizontal: {
      from: horizontal.from + rel.x * (horizontal.to - horizontal.from),
      to: horizontal.from + (rel.x + rel.width) * (horizontal.to - horizontal.from),
    },
    vertical: {
      top: vertical.top + rel.y * (vertical.bottom - vertical.top),
      bottom: vertical.top + (rel.y + rel.height) * (vertical.bottom - vertical.top),
    },
  };
}

/** A wrap print spans the garment, so its decal box reaches the sleeves as well as the torso. */
function continuationRegion(region: GlbPanelRegion, modelWidth: number): GlbPanelRegion {
  return { ...region, horizontal: { from: -modelWidth / 2, to: modelWidth / 2 } };
}

/** A cross-origin model is fetched through this origin: the R2 bucket answers no CORS header. */
function modelLoadUrl(url: string): string {
  return /^https?:/i.test(url) ? `/api/image-proxy?type=model&url=${encodeURIComponent(url)}` : url;
}

function GLBGarmentSurface({ rotation, fitMargin = 1.2, modelUrl = EDITOR_TSHIRT_MODEL_URL, modelFallback = EDITOR_TSHIRT_MODEL_FALLBACK, onError, onReady, capture = false, placements, garmentColor = SVG_MOCKUP_COLOR, printAreas, clipArea = null, sampleDesignUrl, backdrop = DEFAULT_MOCKUP_BACKDROP, hidePrintSurface = true }: { rotation: number; fitMargin?: number; modelUrl?: string; modelFallback?: string; onError: () => void; onReady?: (canvas: HTMLCanvasElement) => void; capture?: boolean; placements: MockupArtworkPlacement[]; garmentColor?: string; printAreas?: readonly SvgMockupPrintArea[]; /** A print-area mockup's surface, which the artwork is cut to. */ clipArea?: SvgMockupPrintArea | null; sampleDesignUrl?: string; /** The scene colour behind the garment, so a card can follow the light/dark theme. */ backdrop?: string; /**
   * Hide the exporter's print mesh. A shirt's placeholder print plane is a separate surface in front
   * of the body, so it must go; a phone case or a mug *is* its print surface, and hiding it leaves a
   * hole you can see the backdrop through.
   */ hidePrintSurface?: boolean }) {
  const hostRef = useRef<HTMLDivElement>(null);
  const viewRef = useRef({ rotation });
  const placementsRef = useRef(placements);
  const garmentRef = useRef<THREE.Group | null>(null);
  const modelRef = useRef<THREE.Object3D | null>(null);
  const meshesRef = useRef<THREE.Mesh[]>([]);
  const decalGroupRef = useRef<THREE.Group | null>(null);
  const regionsRef = useRef<GlbPanelRegions | null>(null);
  const printPlanesRef = useRef<Partial<Record<MockupPanelId, GlbPrintPlaneGeometry>>>({});
  const sampleDesignRef = useRef<string | undefined>(sampleDesignUrl);
  const clipAreaRef = useRef(clipArea);
  const alphaMapRef = useRef<THREE.Texture | null>(null);
  const panelBoundsRef = useRef<Record<MockupPanelId, Bounds2> | null>(null);
  const modelSizeRef = useRef(new THREE.Vector3(1, 1, 1));
  const printAreasRef = useRef(printAreas);
  const onErrorRef = useRef(onError);
  const onReadyRef = useRef(onReady);
  const captureRef = useRef(capture);
  useEffect(() => {
    viewRef.current = { rotation };
    placementsRef.current = placements;
    printAreasRef.current = printAreas;
    sampleDesignRef.current = sampleDesignUrl;
    clipAreaRef.current = clipArea;
  }, [rotation, placements, printAreas, sampleDesignUrl, clipArea]);
  useEffect(() => {
    onErrorRef.current = onError;
  }, [onError]);
  useEffect(() => {
    onReadyRef.current = onReady;
  }, [onReady]);

  const rebuildArtworkDecals = useCallback((nextPlacements: MockupArtworkPlacement[]) => {
    const meshes = meshesRef.current;
    const garment = garmentRef.current;
    const regions = regionsRef.current;
    const panelBounds = panelBoundsRef.current;
    if (!meshes.length || !garment || !regions || !panelBounds) return;
    const previous = decalGroupRef.current;
    if (previous) {
      previous.traverse((object) => {
        if (!(object instanceof THREE.Mesh)) return;
        object.geometry.dispose();
        const material = object.material as THREE.Material & { map?: THREE.Texture | null };
        material.map?.dispose();
        material.dispose();
      });
      garment.remove(previous);
    }
    const decals = new THREE.Group();
    decals.name = "svg-artwork-decal-projections";
    decalGroupRef.current = decals;
    garment.add(decals);
    const modelSize = modelSizeRef.current;
    const loader = new THREE.TextureLoader();
    // A model that names its printed surface carries the print area itself; the artwork becomes a
    // flat plane on that rectangle instead of being projected onto a garment silhouette.
    const addTexturePlane = (texture: THREE.Texture, width: number, height: number, placementOnPlane: ReturnType<typeof projectPlacementToPrintPlane>, name: string) => {
      texture.colorSpace = THREE.SRGBColorSpace;
      texture.anisotropy = 8;
      texture.needsUpdate = true;
      const alphaMap = alphaMapRef.current;
      const material = new THREE.MeshBasicMaterial({ map: texture, transparent: true, alphaMap, depthTest: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, height), material);
      mesh.position.set(placementOnPlane.position.x, placementOnPlane.position.y, placementOnPlane.position.z);
      const { x, y, z } = placementOnPlane.basis;
      mesh.setRotationFromMatrix(new THREE.Matrix4().makeBasis(
        new THREE.Vector3(x.x, x.y, x.z),
        new THREE.Vector3(y.x, y.y, y.z),
        new THREE.Vector3(z.x, z.y, z.z),
      ));
      mesh.name = name;
      mesh.renderOrder = 2;
      decals.add(mesh);
    };
    nextPlacements.forEach((placement) => {
      if (!placement.artworkSvg) return;
      const area = printAreasRef.current?.find((candidate) => candidate.side === (placement.panel === "back-body" ? "back" : "front")) ?? null;
      const artwork = area?.artwork ?? MOCKUP_PANEL_ARTWORK_TRANSFORMS[placement.panel];
      const frame = mockupPlacementFrame(placement, artwork);
      const printPlane = printPlanesRef.current[placement.panel];
      if (printPlane) {
        void (async () => {
          const inlined = await inlineArtworkImages(placement.artworkSvg);
          if (decalGroupRef.current !== decals) return;
          const textureDocument = artworkTextureDocument(inlined, placement.bounds);
          const areaBounds = area?.bounds ?? panelBounds[placement.panel];
          const onPlane = projectPlacementToPrintPlane(frame, areaBounds, printPlane);
          loader.load(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(textureDocument)}`, (texture) => {
            if (decalGroupRef.current !== decals) {
              texture.dispose();
              return;
            }
            addTexturePlane(texture, onPlane.width, onPlane.height, onPlane, `svg-artwork-${placement.id}`);
          });
        })();
        return;
      }
      const region = regions[placement.panel];
      if (!region) return;
      // The built-in fallback print area is the whole panel (the artwork box was authored against
      // the panel), so it keeps the original whole-region mapping. A real print layer is a sub-area
      // of the panel and maps to the matching sub-region of the garment.
      const isSvgArea = area?.source === "svg";
      const areaBounds = isSvgArea ? area.bounds : panelBounds[placement.panel];
      const projectionRegion = isSvgArea
        ? area.continuation
          ? continuationRegion(region, modelSize.x)
          : printAreaRegion(region, area)
        : region;
      const projection = projectSvgPlacementToGlb(frame, areaBounds, projectionRegion, modelSize.z);
      // The texture is the artwork cropped to its own placement box. The decal
      // box carries that same box, so the artwork lands where the 2D mockup
      // shows it instead of shrinking inside the full 1000 x 1200 canvas.
      // A photo referenced by URL is embedded first: a texture is an SVG loaded
      // as an image, and the browser refuses external resources inside one, so
      // the picture would otherwise paint as a broken-image glyph.
      void (async () => {
        const inlined = await inlineArtworkImages(placement.artworkSvg);
        if (decalGroupRef.current !== decals) return;
        const textureDocument = artworkTextureDocument(inlined, placement.bounds);
        loader.load(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(textureDocument)}`, (texture) => {
          if (decalGroupRef.current !== decals) {
            texture.dispose();
            return;
          }
          texture.colorSpace = THREE.SRGBColorSpace;
          texture.anisotropy = 8;
          texture.needsUpdate = true;
          // DecalGeometry emits vertices in the mesh's current world space. The decal group is
          // intentionally a child of `garment`, so build it while that parent is unrotated; otherwise
          // a placement update after the user rotates the model bakes the old rotation into the decal
          // and the parent applies it a second time, making the artwork appear detached.
          const savedGarmentRotationX = garment.rotation.x;
          const savedGarmentRotationY = garment.rotation.y;
          garment.rotation.x = 0;
          garment.rotation.y = 0;
          garment.updateMatrixWorld(true);
          // The torso is found by a ray cast along its outward normal. A sleeve is
          // a tube: the projection carries the surface point and normal, because a
          // ray from +Z passes above the sloped sleeve cap and misses the mesh.
          const isBack = projection.normal < 0;
          const raycaster = new THREE.Raycaster();
          let hitPoint: THREE.Vector3 | null = null;
          let hitMesh: THREE.Mesh | null = null;
          if (projection.surface && projection.normalVector) {
            // Snap the computed tube point onto the real mesh along its outward
            // normal, so the decal is cut into the surface rather than floating
            // just off it, and use the mesh the ray actually hits.
            const normal = projection.normalVector;
            const rayOrigin = new THREE.Vector3(
              projection.surface.x + normal.x * projection.depth,
              projection.surface.y + normal.y * projection.depth,
              projection.surface.z + normal.z * projection.depth,
            );
            raycaster.set(rayOrigin, new THREE.Vector3(-normal.x, -normal.y, -normal.z));
            const surfaceHit = raycaster.intersectObjects(meshes, false)[0];
            hitPoint =
              surfaceHit?.point ??
              new THREE.Vector3(
                projection.surface.x,
                projection.surface.y,
                projection.surface.z,
              );
            hitMesh = (surfaceHit?.object as THREE.Mesh | undefined) ?? (meshes[0] as THREE.Mesh);
          } else {
            const rayOrigin = new THREE.Vector3(
              projection.x,
              projection.y,
              isBack ? -modelSize.z : modelSize.z,
            );
            raycaster.set(rayOrigin, new THREE.Vector3(0, 0, isBack ? 1 : -1));
            const surfaceHit = raycaster.intersectObjects(meshes, false)[0];
            hitPoint = surfaceHit?.point ?? null;
            hitMesh = (surfaceHit?.object as THREE.Mesh | undefined) ?? null;
          }
          if (!hitPoint || !hitMesh) {
            garment.rotation.x = savedGarmentRotationX;
            garment.rotation.y = savedGarmentRotationY;
            garment.updateMatrixWorld(true);
            texture.dispose();
            return;
          }
          const basis = projection.basis;
          const orientation = new THREE.Euler().setFromRotationMatrix(
            new THREE.Matrix4().makeBasis(
              new THREE.Vector3(basis.x.x, basis.x.y, basis.x.z),
              new THREE.Vector3(basis.y.x, basis.y.y, basis.y.z),
              new THREE.Vector3(basis.z.x, basis.z.y, basis.z.z),
            ),
          );
          const decalGeometry = new DecalGeometry(
            hitMesh,
            hitPoint,
            orientation,
            new THREE.Vector3(projection.width, projection.height, projection.depth),
          );
          garment.rotation.x = savedGarmentRotationX;
          garment.rotation.y = savedGarmentRotationY;
          garment.updateMatrixWorld(true);
          const decalMaterial = new THREE.MeshBasicMaterial({ map: texture, transparent: true, depthTest: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
          const decal = new THREE.Mesh(decalGeometry, decalMaterial);
          decal.name = `svg-artwork-${placement.id}`;
          decal.renderOrder = 2;
          decals.add(decal);
        });
      })();
    });
    // The shop's sample design fills the printed surface until the canvas has artwork of its own.
    const sampleUrl = sampleDesignRef.current;
    const samplePlane = printPlanesRef.current["back-body"]
      ?? printPlanesRef.current["front-body"]
      ?? Object.values(printPlanesRef.current).find((plane): plane is GlbPrintPlaneGeometry => Boolean(plane));
    if (sampleUrl && !nextPlacements.length && samplePlane) {
      loader.load(sampleUrl, (texture) => {
        if (decalGroupRef.current !== decals) {
          texture.dispose();
          return;
        }
        addTexturePlane(texture, samplePlane.width, samplePlane.height, {
          position: {
            x: samplePlane.center.x + samplePlane.normal.x * 0.0012,
            y: samplePlane.center.y + samplePlane.normal.y * 0.0012,
            z: samplePlane.center.z + samplePlane.normal.z * 0.0012,
          },
          width: samplePlane.width,
          height: samplePlane.height,
          basis: { x: samplePlane.axisX, y: samplePlane.axisY, z: samplePlane.normal },
        }, "sample-design");
      }, undefined, () => {
        // A design that cannot decode leaves the plane empty; the 2D card still shows the file.
      });
    }
  }, []);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    let disposed = false;
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(backdrop);
    const camera = new THREE.PerspectiveCamera(28, 1, 0.01, 100);
    camera.position.set(0, 0.1, 3.2);
    camera.lookAt(0, 0, 0);
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, preserveDrawingBuffer: captureRef.current });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    host.appendChild(renderer.domElement);
    // setSize(..., false) only sizes the drawing buffer; without an explicit CSS size the
    // canvas displays at device pixels and a HiDPI screen shows only its top-left quarter.
    renderer.domElement.style.width = "100%";
    renderer.domElement.style.height = "100%";
    renderer.domElement.setAttribute("aria-label", "Interactive 3D T-shirt garment");

    scene.add(new THREE.HemisphereLight(0xffffff, 0x88919a, 2.2));
    const key = new THREE.DirectionalLight(0xffffff, 3.4);
    key.position.set(2.5, 3.5, 4);
    key.castShadow = true;
    scene.add(key);
    const fill = new THREE.DirectionalLight(0xdbe8ff, 1.4);
    fill.position.set(-3, 1, 2);
    scene.add(fill);

    const garment = new THREE.Group();
    // The garment turns on Y only; YXZ keeps the order explicit for the decal rebuild.
    garment.rotation.order = "YXZ";
    scene.add(garment);
    let garmentSphere: THREE.Sphere | null = null;
    const fitCameraToGarment = () => {
      if (!garmentSphere) return;
      const verticalFov = THREE.MathUtils.degToRad(camera.fov);
      const horizontalFov = 2 * Math.atan(Math.tan(verticalFov / 2) * Math.max(camera.aspect, 0.01));
      const verticalDistance = garmentSphere.radius / Math.sin(verticalFov / 2);
      const horizontalDistance = garmentSphere.radius / Math.sin(horizontalFov / 2);
      const fitDistance = Math.max(verticalDistance, horizontalDistance) * fitMargin;
      camera.position.set(
        garmentSphere.center.x,
        garmentSphere.center.y,
        garmentSphere.center.z + Math.max(fitDistance, 2.2),
      );
      camera.lookAt(garmentSphere.center);
    };
    const loader = new GLTFLoader();
    const load = (url: string, allowFallback: boolean) => loader.load(modelLoadUrl(url), (gltf) => {
      if (disposed) return;
      const model = gltf.scene;
      const meshes: THREE.Mesh[] = [];
      model.traverse((object) => {
        if (!(object instanceof THREE.Mesh)) return;
        meshes.push(object);
        object.castShadow = true;
        object.receiveShadow = true;
        const namedPrint = printPanelForMeshName(object.name) !== null;
        const hideMesh = namedPrint && hidePrintSurface;
        if (hideMesh) {
          // The exporter's print surface is a placeholder colour, and the artwork plane covers it.
          object.visible = false;
        }
        const materials = Array.isArray(object.material) ? object.material : [object.material];
        materials.forEach((material) => {
          if (!hideMesh && material instanceof THREE.MeshStandardMaterial) {
            // Keep the generated fabric texture's folds/normal map, but tint the garment to
            // the same source colour as the SVG cutting panels.
            material.color.set(garmentColor);
            material.roughness = Math.max(material.roughness, 0.72);
            material.metalness = Math.min(material.metalness, 0.04);
            // The GLB's base-colour map is a mid-grey fabric scan. Multiplying it by the garment
            // colour turned the shirt dark red while the 2D mockup shows the flat source colour,
            // and the artwork's transparent background picked up that dark shade. Keep the normal
            // and roughness maps for the folds and drop the colour map so both surfaces match.
            if (material.map) {
              material.map.dispose();
              material.map = null;
            }
          }
        });
      });
      if (!meshes.length) {
        onErrorRef.current();
        return;
      }
      // The authored model may face any horizontal axis. Measure the garment
      // first, then turn it so the arms run along X and the front faces +Z; the
      // SVG panels and the decal projector both use that frame.
      const authored = collectMeshGeometry(meshes, model);
      // A named Print_* surface is the model's own "this is the front of the product" marker; the
      // neckline heuristic is only for a garment that names no print surface.
      let printMesh: { geometry: MeshGeometryData; panel: MockupPanelId } | null = null;
      for (const mesh of meshes) {
        const panel = printPanelForMeshName(mesh.name);
        if (panel && !printMesh) printMesh = { geometry: collectMeshGeometry([mesh], model), panel };
      }
      const canonical = canonicalizeModel(authored, 1.35, printMesh);
      const printPlanes: Partial<Record<MockupPanelId, GlbPrintPlaneGeometry>> = {};
      for (const mesh of meshes) {
        const panel = printPanelForMeshName(mesh.name);
        if (!panel || printPlanes[panel]) continue;
        const plane = printPlaneFromGeometry(collectMeshGeometry([mesh], model), canonical);
        if (plane) printPlanes[panel] = plane;
      }
      printPlanesRef.current = printPlanes;
      model.rotation.y = canonical.yaw;
      model.updateMatrixWorld(true);
      const bounds = new THREE.Box3().setFromObject(model);
      const size = bounds.getSize(new THREE.Vector3());
      const center = bounds.getCenter(new THREE.Vector3());
      const scale = 1.35 / Math.max(size.x, size.y, size.z, 0.001);
      model.scale.setScalar(scale);
      model.position.set(-center.x * scale, -center.y * scale, -center.z * scale);
      garment.add(model);
      garmentRef.current = garment;
      modelRef.current = model;
      meshesRef.current = meshes;
      modelSizeRef.current = new THREE.Vector3(canonical.size.x, canonical.size.y, canonical.size.z);
      garment.rotation.y = 0;
      garment.updateMatrixWorld(true);
      regionsRef.current = buildGlbPanelRegions(canonical);
      panelBoundsRef.current = measurePanelBounds();
      // Fit the full garment inside the Canvas-matching 5:6 preview card. Using the bounding sphere rather than
      // a fixed camera distance prevents the collar and hem from being cropped at any rotation.
      model.updateMatrixWorld(true);
      // Cut the artwork to the printed surface's own shape (a case's corners and camera hole), so the
      // 3D card does not paint a rectangle where the 2D card shows the product.
      const clip = clipAreaRef.current;
      alphaMapRef.current = null;
      if (clip) {
        const alpha = new THREE.TextureLoader().load(
          `data:image/svg+xml;charset=utf-8,${encodeURIComponent(printAreaAlphaDocument(clip))}`,
          () => {
            if (disposed) return;
            alphaMapRef.current = alpha;
            rebuildArtworkDecals(placementsRef.current);
          },
        );
      }
      rebuildArtworkDecals(placementsRef.current);
      const fittedBounds = new THREE.Box3().setFromObject(model);
      const fittedSphere = fittedBounds.getBoundingSphere(new THREE.Sphere());
      garmentSphere = fittedSphere;
      fitCameraToGarment();
    }, undefined, () => {
      if (disposed) return;
      if (allowFallback) load(modelFallback, false);
      else onErrorRef.current();
    });
    load(modelUrl, true);

    const resize = () => {
      if (!host) return;
      const rect = host.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      camera.aspect = rect.width / rect.height;
      camera.updateProjectionMatrix();
      fitCameraToGarment();
      renderer.setSize(rect.width, rect.height, false);
    };
    const observer = new ResizeObserver(resize);
    observer.observe(host);
    resize();
    let frame = 0;
    let frames = 0;
    let announced = false;
    let readyFrames = 0;
    const animate = () => {
      if (disposed) return;
      garment.rotation.y = THREE.MathUtils.degToRad(viewRef.current.rotation);
      renderer.render(scene, camera);
      frames += 1;
      // The model builds asynchronously and each decal texture loads on its own, so readiness is
      // "a model is on screen and every placement has its plane", not the first animation frame.
      if (!announced && frames > 2 && modelRef.current) {
        const painted = decalGroupRef.current?.children.length ?? 0;
        // A print-area mockup adds its plane when the texture image arrives, which can be before the
        // camera has framed the model: announcing on that frame hands out a blank canvas. Three
        // painted frames later the scene is framed.
        readyFrames = painted >= placementsRef.current.length ? readyFrames + 1 : 0;
        if (readyFrames >= 3) {
          announced = true;
          onReadyRef.current?.(renderer.domElement);
        }
      }
      frame = requestAnimationFrame(animate);
    };
    animate();
    return () => {
      disposed = true;
      cancelAnimationFrame(frame);
      observer.disconnect();
      renderer.dispose();
      scene.traverse((object) => {
        if (!(object instanceof THREE.Mesh)) return;
        object.geometry.dispose();
        const materials = Array.isArray(object.material) ? object.material : [object.material];
        materials.forEach((material) => {
          material.dispose();
          Object.values(material).forEach((value) => {
            if (value instanceof THREE.Texture) value.dispose();
          });
        });
      });
      renderer.domElement.remove();
      garmentRef.current = null;
      modelRef.current = null;
      meshesRef.current = [];
      regionsRef.current = null;
      printPlanesRef.current = {};
      panelBoundsRef.current = null;
      decalGroupRef.current = null;
    };
  }, [garmentColor, fitMargin, modelFallback, modelUrl, clipArea, backdrop, hidePrintSurface, rebuildArtworkDecals]);

  useEffect(() => {
    rebuildArtworkDecals(placements);
  }, [placements, sampleDesignUrl, rebuildArtworkDecals]);

  return <div ref={hostRef} className="absolute inset-0" data-editor-glb-viewer="true" />;
}

/**
 * A 3D mockup built from the product's own SVG paths: the panel outline is extruded into a body,
 * and each placement is a textured plane on the face its panel belongs to. Products with an
 * authored GLB use GLBGarmentSurface instead; this is the SVG-path path (the phone cover today).
 */
function SvgShirtSurface({ rotation, config, onError, placements, garmentColor = SVG_MOCKUP_COLOR, fitMargin = config.fitMargin, backdrop = DEFAULT_MOCKUP_BACKDROP }: { rotation: number; config: EditorMockupDefinition; onError: () => void; placements: MockupArtworkPlacement[]; garmentColor?: string; fitMargin?: number; backdrop?: string }) {
  const hostRef = useRef<HTMLDivElement>(null);
  const viewRef = useRef({ rotation });
  const placementsRef = useRef(placements);
  const garmentRef = useRef<THREE.Group | null>(null);
  const assemblyRef = useRef<SvgGarmentAssembly | null>(null);
  const artworkGroupRef = useRef<THREE.Group | null>(null);
  const sleeveGroupsRef = useRef<Partial<Record<"left-sleeve" | "right-sleeve", THREE.Group>>>({});
  const artworkPlanesRef = useRef(new Map<string, THREE.Mesh>());
  const onErrorRef = useRef(onError);
  useEffect(() => {
    viewRef.current = { rotation };
  }, [rotation]);
  useEffect(() => {
    placementsRef.current = placements;
  }, [placements]);
  useEffect(() => {
    onErrorRef.current = onError;
  }, [onError]);

  const startArtworkTexture = useCallback((mesh: THREE.Mesh, parent: THREE.Group, placement: MockupArtworkPlacement) => {
    if (!placement.artworkSvg || mesh.userData.textureLoading) return;
    if ((mesh.material as THREE.MeshBasicMaterial).map) return;
    mesh.userData.textureLoading = true;
    const token = (mesh.userData.textureToken ?? 0) + 1;
    mesh.userData.textureToken = token;
    void (async () => {
      try {
        const inlined = await inlineArtworkImages(placement.artworkSvg);
        if (mesh.userData.textureToken !== token || mesh.parent !== parent || mesh.userData.disposed) return;
        const document = artworkTextureDocument(inlined, placement.bounds);
        new THREE.TextureLoader().load(
          `data:image/svg+xml;charset=utf-8,${encodeURIComponent(document)}`,
          (texture) => {
            if (mesh.userData.textureToken !== token || mesh.parent !== parent || mesh.userData.disposed) {
              texture.dispose();
              return;
            }
            texture.colorSpace = THREE.SRGBColorSpace;
            texture.anisotropy = 8;
            texture.needsUpdate = true;
            const material = mesh.material as THREE.MeshBasicMaterial;
            material.map = texture;
            material.opacity = 1;
            material.needsUpdate = true;
            mesh.userData.textureLoading = false;
          },
          undefined,
          () => { mesh.userData.textureLoading = false; },
        );
      } catch {
        mesh.userData.textureLoading = false;
      }
    })();
  }, []);

  const rebuildArtwork = useCallback((nextPlacements: MockupArtworkPlacement[]) => {
    const assembly = assemblyRef.current;
    const artworkGroup = artworkGroupRef.current;
    if (!assembly || !artworkGroup) return;
    const wanted = new Set<string>();
    const disposePlane = (mesh: THREE.Mesh) => {
      mesh.userData.disposed = true;
      mesh.parent?.remove(mesh);
      mesh.geometry.dispose();
      const material = mesh.material as THREE.MeshBasicMaterial;
      material.map?.dispose();
      material.dispose();
    };
    nextPlacements.forEach((placement) => {
      if (!placement.artworkSvg) return;
      const panel = placement.panel;
      const panelDefinition = config.panels[panel];
      if (!panelDefinition) return;
      // The torso panels use the mockup's print area; the sleeves keep their own panel transform.
      const area = panel === "front-body" || panel === "back-body" ? mockupPrintAreaFor(config, panel) : null;
      const artwork = area?.artwork ?? MOCKUP_PANEL_ARTWORK_TRANSFORMS[panel];
      const frame = mockupPlacementFrame(placement, artwork);
      const isSleeve = panel === "left-sleeve" || panel === "right-sleeve";
      const parent = isSleeve
        ? sleeveGroupsRef.current[panel as "left-sleeve" | "right-sleeve"]
        : artworkGroup;
      if (!parent) return;
      let data;
      if (isSleeve) {
        const sleeve = assembly.sleeves.find((candidate) => candidate.side === (panel === "left-sleeve" ? "left" : "right"));
        if (!sleeve) return;
        data = sleevePlacement(frame, sleeve, assembly.scale);
      } else {
        data = bodyPlacement(frame, assembly.panelBounds[panel === "back-body" ? "back-body" : "front-body"], assembly.body, panel === "back-body" ? "back" : "front", assembly.scale);
      }
      const textureKey = `${placement.id}|${placement.artworkSvg}|${placement.bounds.x},${placement.bounds.y},${placement.bounds.width},${placement.bounds.height}`;
      const existing = artworkPlanesRef.current.get(placement.id);
      if (existing && existing.userData.textureKey === textureKey && existing.userData.panel === panel) {
        parent.add(existing);
        existing.position.copy(data.position);
        existing.quaternion.copy(data.quaternion);
        existing.scale.set(data.width, data.height, 1);
        wanted.add(placement.id);
        startArtworkTexture(existing, parent, placement);
        return;
      }
      if (existing) {
        disposePlane(existing);
        artworkPlanesRef.current.delete(placement.id);
      }
      const geometry = new THREE.PlaneGeometry(1, 1);
      const material = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, side: THREE.DoubleSide });
      const mesh = new THREE.Mesh(geometry, material);
      mesh.name = `svg-shirt-artwork-${placement.id}`;
      mesh.renderOrder = 2;
      mesh.userData.textureKey = textureKey;
      mesh.userData.panel = panel;
      mesh.position.copy(data.position);
      mesh.quaternion.copy(data.quaternion);
      mesh.scale.set(data.width, data.height, 1);
      parent.add(mesh);
      artworkPlanesRef.current.set(placement.id, mesh);
      wanted.add(placement.id);
      startArtworkTexture(mesh, parent, placement);
    });
    artworkPlanesRef.current.forEach((mesh, id) => {
      if (wanted.has(id)) return;
      disposePlane(mesh);
      artworkPlanesRef.current.delete(id);
    });
  }, [config, startArtworkTexture]);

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
    renderer.shadowMap.type = THREE.PCFShadowMap;
    host.appendChild(renderer.domElement);
    // setSize(..., false) only sizes the drawing buffer; without an explicit CSS size the
    // canvas displays at device pixels and a HiDPI screen shows only its top-left quarter.
    renderer.domElement.style.width = "100%";
    renderer.domElement.style.height = "100%";
    renderer.domElement.setAttribute("aria-label", "Interactive 3D T-shirt garment");

    scene.add(new THREE.HemisphereLight(0xffffff, 0x88919a, 2.2));
    const key = new THREE.DirectionalLight(0xffffff, 3.4);
    key.position.set(2.5, 3.5, 4);
    key.castShadow = true;
    scene.add(key);
    const fill = new THREE.DirectionalLight(0xdbe8ff, 1.4);
    fill.position.set(-3, 1, 2);
    scene.add(fill);
    const backLight = new THREE.DirectionalLight(0xffffff, 0.8);
    backLight.position.set(0, 1, -4);
    scene.add(backLight);

    const garment = new THREE.Group();
    garment.rotation.order = "YXZ";
    scene.add(garment);
    garmentRef.current = garment;
    let sphere: THREE.Sphere | null = null;
    const fitCameraToGarment = () => {
      if (!sphere) return;
      const verticalFov = THREE.MathUtils.degToRad(camera.fov);
      const horizontalFov = 2 * Math.atan(Math.tan(verticalFov / 2) * Math.max(camera.aspect, 0.01));
      const fitDistance = Math.max(
        sphere.radius / Math.sin(verticalFov / 2),
        sphere.radius / Math.sin(horizontalFov / 2),
      ) * fitMargin;
      camera.position.set(sphere.center.x, sphere.center.y, sphere.center.z + Math.max(fitDistance, 2.2));
      camera.lookAt(sphere.center);
    };
    const resize = () => {
      const width = host.clientWidth || 1;
      const height = host.clientHeight || 1;
      renderer.setSize(width, height, false);
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
      fitCameraToGarment();
    };
    const observer = new ResizeObserver(resize);
    observer.observe(host);
    resize();

    let assembly: SvgGarmentAssembly | null = null;
    try {
      assembly = buildSvgGarment(config.panels, SVG_GARMENT_TARGET_HEIGHT);
    } catch {
      assembly = null;
    }
    if (!assembly) {
      onErrorRef.current();
      observer.disconnect();
      renderer.dispose();
      renderer.domElement.remove();
      return;
    }
    assemblyRef.current = assembly;
    const fabricNormal = createFabricNormalMap();
    const bodyMaterial = new THREE.MeshStandardMaterial({
      color: garmentColor,
      roughness: 0.88,
      metalness: 0,
      normalMap: fabricNormal,
      normalScale: new THREE.Vector2(0.28, 0.28),
      side: THREE.DoubleSide,
    });
    const collarMaterial = new THREE.MeshStandardMaterial({
      color: garmentColor,
      roughness: 0.78,
      metalness: 0,
      normalMap: fabricNormal,
      normalScale: new THREE.Vector2(0.22, 0.22),
      side: THREE.DoubleSide,
    });
    garment.add(new THREE.Mesh(assembly.body.side, bodyMaterial));
    garment.add(new THREE.Mesh(assembly.body.bottomCap, bodyMaterial));
    garment.add(new THREE.Mesh(assembly.body.shoulderBand, bodyMaterial));
    garment.add(new THREE.Mesh(assembly.body.collar, collarMaterial));

    const sleeveGroups: Partial<Record<"left-sleeve" | "right-sleeve", THREE.Group>> = {};
    const shoulderX = assembly.body.topHalfWidth * 0.75;
    const shoulderY = assembly.body.topY - 0.1;
    for (const sleeve of assembly.sleeves) {
      const group = new THREE.Group();
      group.add(new THREE.Mesh(sleeve.geometry, bodyMaterial));
      group.add(new THREE.Mesh(sleeve.cap, bodyMaterial));
      group.add(new THREE.Mesh(sleeve.cuff, collarMaterial));
      const sign = sleeve.side === "right" ? 1 : -1;
      group.position.set(sign * shoulderX, shoulderY, 0);
      group.rotation.set(0, 0, -sign * THREE.MathUtils.degToRad(42));
      garment.add(group);
      sleeveGroups[sleeve.side === "right" ? "right-sleeve" : "left-sleeve"] = group;
    }
    sleeveGroupsRef.current = sleeveGroups;

    const artworkGroup = new THREE.Group();
    artworkGroup.name = "svg-shirt-artwork";
    garment.add(artworkGroup);
    artworkGroupRef.current = artworkGroup;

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
      artworkGroupRef.current = null;
      sleeveGroupsRef.current = {};
      artworkPlanesRef.current.clear();
    };
  }, [config, garmentColor, fitMargin, backdrop, rebuildArtwork]);

  useEffect(() => {
    rebuildArtwork(placements);
  }, [placements, rebuildArtwork]);

  return <div ref={hostRef} className="absolute inset-0" data-editor-svg-shirt-viewer="true" />;
}

function SvgPathGarmentSurface({ rotation, config, onError, placements }: { rotation: number; config: EditorMockupDefinition; onError: () => void; placements: MockupArtworkPlacement[] }) {
  const product = config.product;
  const hostRef = useRef<HTMLDivElement>(null);
  const viewRef = useRef({ rotation });
  const placementsRef = useRef(placements);
  const garmentRef = useRef<THREE.Group | null>(null);
  const decalGroupRef = useRef<THREE.Group | null>(null);
  const svgSpaceRef = useRef<{ scale: number; centerX: number; centerY: number; halfDepth: number } | null>(null);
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
    const space = svgSpaceRef.current;
    if (!garment || !space) return;
    const previous = decalGroupRef.current;
    if (previous) {
      previous.traverse((object) => {
        if (!(object instanceof THREE.Mesh)) return;
        object.geometry.dispose();
        const material = object.material as THREE.Material & { map?: THREE.Texture | null };
        material.map?.dispose();
        material.dispose();
      });
      garment.remove(previous);
    }
    const decals = new THREE.Group();
    decals.name = "svg-path-artwork";
    decalGroupRef.current = decals;
    garment.add(decals);
      const textureLoader = new THREE.TextureLoader();
    nextPlacements.forEach((placement) => {
      const panel = config.panels[placement.panel];
      if (!panel || !placement.artworkSvg) return;
      const frame = mockupPlacementFrame(placement, panel.artwork);
      void (async () => {
        const inlined = await inlineArtworkImages(placement.artworkSvg);
        if (decalGroupRef.current !== decals) return;
        const documentSvg = artworkTextureDocument(inlined, placement.bounds);
        textureLoader.load(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(documentSvg)}`, (texture) => {
          if (decalGroupRef.current !== decals) {
            texture.dispose();
            return;
          }
          texture.colorSpace = THREE.SRGBColorSpace;
          texture.anisotropy = 8;
          // The case face is flat and head-on: mipmaps only soften the downscaled text here.
          texture.generateMipmaps = false;
          texture.minFilter = THREE.LinearFilter;
          texture.needsUpdate = true;
          const modelPlacement = svgPanelModelPlacement(
            placement.panel,
            frame,
            panel.bounds,
            space.scale,
            space.halfDepth,
          );
          const plane = new THREE.Mesh(
            new THREE.PlaneGeometry(modelPlacement.width, modelPlacement.height),
            new THREE.MeshBasicMaterial({ map: texture, transparent: true, depthWrite: false, side: THREE.DoubleSide }),
          );
          plane.rotation.z = -(modelPlacement.rotation * Math.PI) / 180;
          plane.renderOrder = 2;
          const holder = new THREE.Group();
          holder.position.set(modelPlacement.position.x, modelPlacement.position.y, modelPlacement.position.z);
          holder.rotation.y = modelPlacement.facing;
          holder.add(plane);
          decals.add(holder);
        });
      })();
    });
  }, [product]);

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
    // setSize(..., false) only sizes the drawing buffer; without an explicit CSS size the
    // canvas displays at device pixels and a HiDPI screen shows only its top-left quarter.
    renderer.domElement.style.width = "100%";
    renderer.domElement.style.height = "100%";
    renderer.domElement.setAttribute("aria-label", `Interactive 3D ${config.label.replace(" SVG mockup", "")}`);

    scene.add(new THREE.HemisphereLight(0xffffff, 0x88919a, 3.0));
    const key = new THREE.DirectionalLight(0xffffff, 4.8);
    key.position.set(2.5, 3.5, 4);
    key.castShadow = true;
    scene.add(key);
    const fill = new THREE.DirectionalLight(0xdbe8ff, 2.0);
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
      const width = host.clientWidth || 1;
      const height = host.clientHeight || 1;
      renderer.setSize(width, height, false);
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
      fitCameraToGarment();
    };
    const observer = new ResizeObserver(resize);
    observer.observe(host);
    resize();

    const build = async () => {
      let svgText = "";
      try {
        const response = await fetch(config.svgUrl);
        if (!response.ok) throw new Error("mockup svg");
        svgText = await response.text();
      } catch {
        try {
          const response = await fetch(config.svgFallback);
          if (!response.ok) throw new Error("mockup svg");
          svgText = await response.text();
        } catch {
          onErrorRef.current();
          return;
        }
      }
      if (disposed) return;
      // The panel paths are the source of the 3D body: take the printable back panel when the
      // product has one, else the first panel, and extrude that outline.
      const documentSvg = new DOMParser().parseFromString(svgText, "image/svg+xml");
      const backPath = documentSvg.getElementById("back-body")?.getAttribute("d")
        ?? config.panels["back-body"]?.path
        ?? Object.values(config.panels)[0]?.path;
      if (!backPath) {
        onErrorRef.current();
        return;
      }
      const data = new SVGLoader().parse(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 3000 3500"><path d="${backPath.replace(/"/g, "&quot;")}"/></svg>`);
      const shapes = data.paths.flatMap((path) => SVGLoader.createShapes(path));
      if (!shapes.length) {
        onErrorRef.current();
        return;
      }
      const depthSvg = 90;
      const geometry = new THREE.ExtrudeGeometry(shapes, { depth: depthSvg, bevelEnabled: true, bevelThickness: 10, bevelSize: 10, bevelSegments: 3, curveSegments: 32 });
      // SVG's Y axis points down. A 180 degree rotation about X flips Y into place and keeps the
      // triangle winding positive; a negative Y scale would reverse it, culling the near cap and
      // letting artwork from the far side show through the body.
      geometry.rotateX(Math.PI);
      geometry.computeBoundingBox();
      const rawBox = geometry.boundingBox!;
      const rawCenter = rawBox.getCenter(new THREE.Vector3());
      const rawSize = rawBox.getSize(new THREE.Vector3());
      const scale = 1.35 / Math.max(rawSize.x, rawSize.y, 0.001);
      geometry.scale(scale, scale, scale);
      geometry.translate(-rawCenter.x * scale, -rawCenter.y * scale, -rawCenter.z * scale);
      // The source case is a flat gradient (#eef1f4 -> #d5dade -> #b7bec4). Bake that gradient into
      // vertex colours so the 3D case keeps the SVG mockup's colour instead of drifting with the
      // lighting; the camera bump and lenses stay lit so the model still reads as 3D.
      geometry.computeBoundingBox();
      const positions = geometry.getAttribute("position");
      const vertexColours = new Float32Array(positions.count * 3);
      const bounds = geometry.boundingBox!;
      const spanX = Math.max(bounds.max.x - bounds.min.x, 1e-6);
      const spanY = Math.max(bounds.max.y - bounds.min.y, 1e-6);
      const caseStops = (config.caseGradient?.length
        ? config.caseGradient
        : [{ at: 0, color: "#eef1f4" }, { at: 1, color: "#b7bec4" }]
      ).map((stop) => ({
        at: stop.at,
        rgb: [
          parseInt(stop.color.slice(1, 3), 16) / 255,
          parseInt(stop.color.slice(3, 5), 16) / 255,
          parseInt(stop.color.slice(5, 7), 16) / 255,
        ],
      }));
      const toLinear = (value: number) => (value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4);
      for (let index = 0; index < positions.count; index += 1) {
        const t = Math.min(1, Math.max(0, ((positions.getX(index) - bounds.min.x) / spanX + (positions.getY(index) - bounds.min.y) / spanY) / 2));
        const upper = caseStops.find((stop) => stop.at >= t) ?? caseStops[caseStops.length - 1];
        const lower = [...caseStops].reverse().find((stop) => stop.at <= t) ?? caseStops[0];
        const span = upper.at - lower.at || 1;
        const mix = (t - lower.at) / span;
        for (let channel = 0; channel < 3; channel += 1) {
          const value = lower.rgb[channel] + (upper.rgb[channel] - lower.rgb[channel]) * mix;
          vertexColours[index * 3 + channel] = toLinear(value);
        }
      }
      geometry.setAttribute("color", new THREE.BufferAttribute(vertexColours, 3));
      const mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ vertexColors: true }));
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      garment.add(mesh);
      if (product === "Phone") {
        // A case has a raised camera module; keeping it makes the slab read as a phone.
        const bumpWidth = 360 * scale;
        const bumpDepth = 42 * scale;
        const bumpZ = (rawSize.z / 2) * scale + bumpDepth / 2;
        const bump = new THREE.Mesh(
          new RoundedBoxGeometry(bumpWidth, bumpWidth, bumpDepth, 4, 74 * scale),
          new THREE.MeshStandardMaterial({ color: "#23282d", roughness: 0.5, metalness: 0.08 }),
        );
        // The geometry was rotated 180 degrees about X, so SVG y maps to -y in model space.
        bump.position.set((1962 - rawCenter.x) * scale, (-972 - rawCenter.y) * scale, bumpZ);
        bump.castShadow = true;
        garment.add(bump);
        const lensMaterial = new THREE.MeshStandardMaterial({ color: "#10161b", roughness: 0.35, metalness: 0.2 });
        for (const [lensX, lensY] of [[1872, 882], [1872, 1062], [2052, 882]] as const) {
          const lens = new THREE.Mesh(new THREE.CylinderGeometry(58 * scale, 58 * scale, 10 * scale, 32), lensMaterial);
          lens.rotation.x = Math.PI / 2;
          lens.position.set((lensX - rawCenter.x) * scale, (-lensY - rawCenter.y) * scale, bumpZ + bumpDepth / 2 + 3 * scale);
          garment.add(lens);
        }
        const flash = new THREE.Mesh(
          new THREE.CylinderGeometry(26 * scale, 26 * scale, 8 * scale, 24),
          new THREE.MeshStandardMaterial({ color: "#e8ecef", roughness: 0.3 }),
        );
        flash.rotation.x = Math.PI / 2;
        flash.position.set((2052 - rawCenter.x) * scale, (-1062 - rawCenter.y) * scale, bumpZ + bumpDepth / 2 + 2 * scale);
        garment.add(flash);
      }
      garmentRef.current = garment;
      // Use the measured z extent, not the extrusion depth: the bevel adds to it, and a plane
      // parked at depth/2 would sit inside the bevel and be hidden by the case.
      svgSpaceRef.current = { scale, centerX: rawCenter.x, centerY: rawCenter.y, halfDepth: (rawSize.z / 2) * scale };
      garment.updateMatrixWorld(true);
      const fitted = new THREE.Box3().setFromObject(garment).getBoundingSphere(new THREE.Sphere());
      sphere = fitted;
      fitCameraToGarment();
      rebuildArtwork(placementsRef.current);
    };
    void build();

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
      renderer.domElement.remove();
      garment.traverse((object) => {
        if (!(object instanceof THREE.Mesh)) return;
        object.geometry.dispose();
        const materials = Array.isArray(object.material) ? object.material : [object.material];
        materials.forEach((material) => {
          (material as THREE.Material & { map?: THREE.Texture | null }).map?.dispose();
          material.dispose();
        });
      });
      renderer.dispose();
      garmentRef.current = null;
      decalGroupRef.current = null;
      svgSpaceRef.current = null;
    };
  }, [product, rebuildArtwork]);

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

const USE_SVG_BUILT_TSHIRT = false;

function ThreeDPreview({ rotation, config, modelUrl, modelFallback, onModelError, placements, liveArtworkSvg, sampleDesignUrl, backdrop = DEFAULT_MOCKUP_BACKDROP }: { rotation: number; config: EditorMockupDefinition; modelUrl?: string; modelFallback?: string; onModelError: () => void; placements: MockupArtworkPlacement[]; liveArtworkSvg?: string; sampleDesignUrl?: string; backdrop?: string }) {
  // The T-shirt is built from the SVG panel paths; the authored GLB stays as a fallback if the
  // path mesh cannot be assembled.
  const [svgFailed, setSvgFailed] = useState(false);
  // The SVG-built garment is experimental: it reads as a shirt but does not yet match the
  // authored GLB's silhouette (sleeve cap, crew neck, shoulder slope). Keep the GLB as the
  // shipped look until that comparison passes.
  const svgShirt = USE_SVG_BUILT_TSHIRT && config.product === "T-Shirt" && !svgFailed;
  // The editor's live design is the print, so it goes on the shirt beside any dropped copies.
  // A new array identity only when the serialized artwork changes, or a rotate drag would reload
  // every decal texture.
  const livePanel = liveMockupPanel(config);
  const shirtPlacements = useMemo<MockupArtworkPlacement[]>(() => (
    liveArtworkSvg
      ? [{
        id: "editor-live-front",
        layerId: "editor-live-front",
        panel: livePanel,
        offsetX: 0,
        offsetY: 0,
        scale: { x: 1, y: 1 },
        rotation: 0,
        bounds: { x: 0, y: 0, width: 1000, height: 1200 },
        artworkSvg: liveArtworkSvg,
      }, ...placements]
      : placements
  ), [liveArtworkSvg, livePanel, placements]);
  return (
    <div className="absolute inset-2 overflow-hidden rounded-lg border border-slate-200 bg-[#f7f8fa]" data-editor-mockup-3d-surface="true" data-editor-mockup-panel-source={Object.keys(config.panels).join(",")}>
      {svgShirt ? (
        <SvgShirtSurface rotation={rotation} config={config} fitMargin={config.fitMargin} onError={() => setSvgFailed(true)} placements={shirtPlacements} garmentColor={config.modelColor} backdrop={backdrop} />
      ) : modelUrl ? (
        <GLBGarmentSurface rotation={rotation} fitMargin={config.fitMargin} modelUrl={modelUrl} modelFallback={modelFallback} onError={onModelError} placements={shirtPlacements} garmentColor={config.modelColor} printAreas={config.printAreas} clipArea={config.hideSourceImage ? config.printAreas?.[0] ?? null : null} sampleDesignUrl={sampleDesignUrl} backdrop={backdrop} hidePrintSurface={config.product === "T-Shirt"} />
      ) : (
        <SvgPathGarmentSurface rotation={rotation} config={config} onError={onModelError} placements={shirtPlacements} />
      )}
    </div>
  );
}

/** Compact product-page viewer that reuses the same real GLB garment as the Editor. */
const PRODUCT_SIZE_SCALE: Record<string, number> = { XS: 0.94, S: 0.97, M: 1, L: 1.03, XL: 1.06, XXL: 1.09 };

export function ProductRotation3DIcon({ marker = true }: { marker?: boolean } = {}) {
  return (
    <svg data-product-3d-rotation-icon={marker ? "true" : undefined} aria-hidden="true" viewBox="0 0 32 32" className="h-5 w-5 shrink-0" fill="none" stroke="currentColor" strokeWidth="1.55" strokeLinecap="round" strokeLinejoin="round">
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

export function Product3DMockup({ product = "T-Shirt", variant = null, garmentColor, garmentSize, artworkSvg, backArtworkSvg, showControls = true, showRotationControl = false, scaleMultiplier = 1, fitMargin, initialRotation = 18, rotation: controlledRotation, onRotationChange, onReady, capture = false, backdrop = DEFAULT_MOCKUP_BACKDROP }: { /** The product whose mockup definition, model and print panel are used. */ product?: EditorProduct; variant?: string | null; garmentColor?: string; garmentSize?: string; artworkSvg?: string; backArtworkSvg?: string; showControls?: boolean; showRotationControl?: boolean; scaleMultiplier?: number; /** Camera distance: below 1 fills more of the frame. */ fitMargin?: number; /** Yaw the garment opens at; 0 is head-on, which a product card wants. */ initialRotation?: number; /** Controlled yaw, for a parent that owns the rotation bar. */ rotation?: number; onRotationChange?: (degrees: number) => void; onReady?: (canvas: HTMLCanvasElement) => void; capture?: boolean; /** Scene colour behind the garment; the shop passes its theme surface. */ backdrop?: string }) {
  const baseConfig = useMemo(() => editorMockupFor(product, variant), [product, variant]);
  // The parsed file decides which panel prints and what shape it is; the built-in definition only
  // knows the T-shirt's front/back. Without this a phone case has no print plane to put artwork on.
  const config = useEditorMockupConfig(baseConfig);
  // `editorMockupFor` already applied the resolution order (R2 pack → shelf → SVG-extruded).
  const modelUrl = config.modelUrl;
  const modelFallback = config.modelFallback;
  // The panel the mockup prints on: the T-shirt's front, a phone cover's back.
  const printPanel = liveMockupPanel(config);
  // A T-shirt keeps the product page's 1.2 fit (the editor's 0.80 crops the media box); a flat case
  // takes its own definition's margin.
  const resolvedFit = fitMargin ?? (product === "T-Shirt" ? 1.2 : config.fitMargin ?? 1.2);
  // A product whose printed surface is its back (a phone case) opens showing that face: the model is
  // canonicalised so a back print faces away at 0°, so the shop's opening view is 180° further round.
  const opensOnBack = printPanel === "back-body" && Boolean(config.hideSourceImage);
  const openingRotation = (initialRotation + (opensOnBack ? 180 : 0)) % 360;
  const [ownRotation, setOwnRotation] = useState(openingRotation);
  const rotation = controlledRotation ?? ownRotation;
  const setRotation = (degrees: number) => {
    if (controlledRotation === undefined) setOwnRotation(degrees);
    onRotationChange?.(degrees);
  };
  const [zoom, setZoom] = useState(1);
  const [modelFailed, setModelFailed] = useState(false);
  const [bagDecalPanel, setBagDecalPanel] = useState<"front-body" | "back-body">("front-body");
  const [bagDecalX, setBagDecalX] = useState(0);
  const [bagDecalY, setBagDecalY] = useState(0);
  const [bagDecalScale, setBagDecalScale] = useState(1);
  const [bagDecalRotation, setBagDecalRotation] = useState(0);
  const rotationDragRef = useRef<RotationDrag | null>(null);
  const handleModelError = useCallback(() => setModelFailed(true), []);
  const sizeScale = PRODUCT_SIZE_SCALE[(garmentSize ?? "").toUpperCase()] ?? 1;

  useEffect(() => {
    if (product !== "Bag") return;
    setBagDecalPanel(printPanel === "back-body" ? "back-body" : "front-body");
  }, [product, printPanel]);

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
      panel: product === "Bag" ? bagDecalPanel : printPanel,
      offsetX: product === "Bag" ? bagDecalX : 0,
      offsetY: product === "Bag" ? bagDecalY : 0,
      scale: { x: product === "Bag" ? bagDecalScale : 1, y: product === "Bag" ? bagDecalScale : 1 },
      rotation: product === "Bag" ? bagDecalRotation : 0,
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
  ], [artworkSvg, backArtworkSvg, bagDecalPanel, bagDecalRotation, bagDecalScale, bagDecalX, bagDecalY, printPanel, product]);
  if (modelFailed) return <div data-product-3d-fallback className="flex h-full items-center justify-center text-[10px] text-text-muted">3D mockup unavailable</div>;
  return (
    <div
      className="relative h-full w-full overflow-hidden bg-[#f7f8fa]"
      data-product-3d-mockup="true"
      data-product-3d-panel={printPanel}
      data-product-3d-placements={placements.length}
      data-product-3d-artwork={placements[0]?.artworkSvg ? "true" : "false"}
      data-product-garment-size={garmentSize ?? "default"}
    >
      <div className="absolute inset-0 touch-none transition-transform duration-200" style={{ transform: `scale(${zoom * sizeScale * scaleMultiplier})`, transformOrigin: "center center" }}>
        <GLBGarmentSurface rotation={rotation} onError={handleModelError} onReady={onReady} capture={capture} fitMargin={resolvedFit} modelUrl={modelUrl} modelFallback={modelFallback} printAreas={config.printAreas} clipArea={config.hideSourceImage ? config.printAreas?.[0] ?? null : null} placements={placements} garmentColor={garmentColor ?? config.modelColor} backdrop={backdrop} hidePrintSurface={product === "T-Shirt"} />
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
      {product === "Bag" && artworkSvg ? (
        <div data-bag-decal-controls="true" className="absolute inset-x-3 top-3 z-10 grid gap-2 rounded-xl bg-white/90 p-3 text-[10px] text-text-secondary shadow-md backdrop-blur">
          <div className="flex items-center justify-between gap-2">
            <span className="font-medium text-text-primary">Bag artwork</span>
            <select aria-label="Bag artwork surface" value={bagDecalPanel} onChange={(event) => setBagDecalPanel(event.target.value as "front-body" | "back-body")} className="rounded-md border border-border/70 bg-white px-1.5 py-1 text-[10px] text-text-primary">
              <option value="front-body">Front</option>
              <option value="back-body">Back</option>
            </select>
          </div>
          <label className="grid grid-cols-[3.5rem_1fr_2.5rem] items-center gap-2">
            <span>X offset</span>
            <input aria-label="Bag artwork X offset" type="range" min={-0.45} max={0.45} step={0.01} value={bagDecalX} onChange={(event) => setBagDecalX(Number(event.target.value))} className="accent-emerald-500" />
            <output className="text-right tabular-nums">{bagDecalX.toFixed(2)}</output>
          </label>
          <label className="grid grid-cols-[3.5rem_1fr_2.5rem] items-center gap-2">
            <span>Y offset</span>
            <input aria-label="Bag artwork Y offset" type="range" min={-0.45} max={0.45} step={0.01} value={bagDecalY} onChange={(event) => setBagDecalY(Number(event.target.value))} className="accent-emerald-500" />
            <output className="text-right tabular-nums">{bagDecalY.toFixed(2)}</output>
          </label>
          <label className="grid grid-cols-[3.5rem_1fr_2.5rem] items-center gap-2">
            <span>Scale</span>
            <input aria-label="Bag artwork scale" type="range" min={0.25} max={2} step={0.01} value={bagDecalScale} onChange={(event) => setBagDecalScale(Number(event.target.value))} className="accent-emerald-500" />
            <output className="text-right tabular-nums">{bagDecalScale.toFixed(2)}</output>
          </label>
          <label className="grid grid-cols-[3.5rem_1fr_2.5rem] items-center gap-2">
            <span>Angle</span>
            <input aria-label="Bag artwork rotation" type="range" min={-180} max={180} step={1} value={bagDecalRotation} onChange={(event) => setBagDecalRotation(Number(event.target.value))} className="accent-emerald-500" />
            <output className="text-right tabular-nums">{Math.round(bagDecalRotation)}°</output>
          </label>
          <button type="button" onClick={() => { setBagDecalX(0); setBagDecalY(0); setBagDecalScale(1); setBagDecalRotation(0); }} className="justify-self-end rounded-md border border-border/70 px-2 py-1 text-[10px] text-text-primary hover:bg-surface-muted">Reset</button>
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

export default function EditorMockupPreview({ mode = "2d", product = "T-Shirt", variant = null, placements = [], showGrid = false, selectedPlacementId = null, live = null, liveArtworkSvg, onPlacementPointerDown, onPlacementPointerMove, onPlacementPointerUp }: { mode?: "2d" | "3d"; product?: EditorProduct; variant?: string | null; placements?: MockupArtworkPlacement[]; showGrid?: boolean; selectedPlacementId?: string | null; live?: MockupLiveArtwork | null; liveArtworkSvg?: string; onPlacementPointerDown?: PlacementPointerHandler; onPlacementPointerMove?: PlacementPointerHandler; onPlacementPointerUp?: PlacementPointerHandler }) {
  const show3D = mode === "3d";
  const baseConfig = useMemo(() => editorMockupFor(product, variant), [product, variant]);
  // The parsed file decides which panel prints and what shape it is; the built-in definition only
  // knows the T-shirt's front/back. Without this a phone case has no print plane to put artwork on.
  const config = useEditorMockupConfig(baseConfig);
  // `editorMockupFor` applied the resolution order for this variant (a cutting, a phone brand + model).
  const effectiveConfig = useEditorMockupConfig(config);
  const modelUrl = effectiveConfig.modelUrl;
  const modelFallback = effectiveConfig.modelFallback;
  // The shop's sample design fills the card until the canvas has artwork of its own. An empty canvas
  // still serializes a wrapper <g> per layer, so the markup has to be read for painted elements.
  const liveHasArtwork = live ? designLayersHaveArtwork(live.layers) : ARTWORK_ELEMENT.test(liveArtworkSvg ?? "");
  const sampleDesignUrl = effectiveConfig.sampleDesignUrl
    && placements.length === 0
    && !liveHasArtwork
    ? `/api/design-svg?url=${encodeURIComponent(effectiveConfig.sampleDesignUrl)}`
    : undefined;
  // An empty canvas paints nothing, so the 3D card must not carry a blank decal for it.
  const printedArtworkSvg = liveHasArtwork ? liveArtworkSvg : undefined;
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
        <span>{show3D ? (modelFailed ? "3D Mockup · SVG fallback" : config.modelUrl ? "3D Mockup · GLB garment" : "3D Mockup · SVG model") : config.label}</span>
        {show3D && <span aria-live="polite">↔ {Math.round(rotation)}°</span>}
      </div>
      <div className="relative overflow-visible">
        <div className={`relative ${show3D ? "aspect-[5/6]" : "aspect-square"} w-full overflow-hidden rounded-lg border border-border bg-white shadow-sm`} data-editor-mockup-view={show3D ? "3d" : "svg"} data-editor-mockup-product={product}>
          {show3D && !modelFailed ? (
            <div className="absolute inset-0 cursor-grab touch-none active:cursor-grabbing" onPointerDown={startRotationDrag} onPointerMove={moveRotationDrag} onPointerUp={endRotationDrag} onPointerCancel={endRotationDrag} onLostPointerCapture={endRotationDrag} data-editor-mockup-interactive="true">
              <ThreeDPreview rotation={rotation} config={effectiveConfig} modelUrl={modelUrl ?? effectiveConfig.modelUrl} modelFallback={modelFallback ?? effectiveConfig.modelFallback} onModelError={handleModelError} placements={placements} liveArtworkSvg={printedArtworkSvg} sampleDesignUrl={sampleDesignUrl} />
            </div>
          ) : show3D ? (
            <div className="absolute inset-2 flex items-center justify-center [perspective:900px]" data-editor-mockup-interactive="true">
              <div className="relative h-[94%] w-[92%] [transform-style:preserve-3d]" style={{ transform: `rotateX(-7deg) rotateY(${rotation}deg)` }} data-editor-mockup-3d-surface="fallback" data-editor-mockup-panel-source={SOURCE_PANEL_IDS.join(",")}>
                <div className="absolute inset-0 overflow-hidden rounded-[18%] border border-white/60 bg-[#c7cdd1] shadow-[0_28px_38px_rgba(38,48,57,0.3)] [backface-visibility:hidden] [transform:translateZ(10px)]">{product === "Phone" ? <PhoneFace face="front" /> : <TShirtFace face="front" />}</div>
                <div className="absolute inset-0 overflow-hidden rounded-[18%] border border-white/50 bg-[#b8c0c5] shadow-[0_28px_38px_rgba(38,48,57,0.22)] [backface-visibility:hidden] [transform:rotateY(180deg) translateZ(10px)]">{product === "Phone" ? <PhoneFace face="back" /> : <TShirtFace face="back" />}</div>
              </div>
            </div>
          ) : (
            <div className="absolute inset-2 overflow-hidden rounded-md" data-editor-mockup-2d="true"><MockupSvgSurface placements={placements} config={effectiveConfig} showGrid={showGrid} selectedPlacementId={selectedPlacementId} onPlacementPointerDown={onPlacementPointerDown} onPlacementPointerMove={onPlacementPointerMove} onPlacementPointerUp={onPlacementPointerUp} live={live} sampleDesignUrl={sampleDesignUrl} /></div>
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
