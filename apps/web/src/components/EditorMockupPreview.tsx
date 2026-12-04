"use client";

import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";

export const EDITOR_TSHIRT_MOCKUP_SVG_URL = "https://pub-0ad8fb6584684739bddd9da2801df422.r2.dev/mockups/t%20shirt%20patten.svg";
export const EDITOR_TSHIRT_MOCKUP_SVG_FALLBACK = "/editor/mockups/2d/tshirtpatten.svg";
export const EDITOR_TSHIRT_MODEL_URL = "https://pub-0ad8fb6584684739bddd9da2801df422.r2.dev/models/t-shirt.glb";
export const EDITOR_TSHIRT_MODEL_FALLBACK = "/editor/mockups/3d/tshirt-oversized-base.glb";

const SOURCE_PANEL_IDS = ["front-body", "back-body", "left-sleeve", "right-sleeve"] as const;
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
const PANEL_ARTWORK_TRANSFORMS = {
  "front-body": "translate(152 1395) scale(1.245 1.0125)",
  "back-body": "translate(1618 1478) scale(1.245 1.36)",
  "left-sleeve": "translate(325 330) scale(1.15 0.58)",
  "right-sleeve": "translate(1645 330) scale(1.15 0.58)",
} as const;

type RotationDrag = { pointerId: number; startX: number; startRotation: number };
type ShirtFace = "front" | "back";
export type MockupPanelId = keyof typeof PANEL_PATHS;
export type MockupArtworkPlacement = { panel: MockupPanelId; offsetX: number; offsetY: number; artworkSvg: string };

type PlacementPointerHandler = (event: ReactPointerEvent<SVGRectElement>) => void;

function MockupSvgSurface({ artworkSvg, showGrid, placement, onPlacementPointerDown, onPlacementPointerMove, onPlacementPointerUp }: { artworkSvg?: string; showGrid?: boolean; placement?: MockupArtworkPlacement | null; onPlacementPointerDown?: PlacementPointerHandler; onPlacementPointerMove?: PlacementPointerHandler; onPlacementPointerUp?: PlacementPointerHandler }) {
  const placedArtworkSvg = placement?.artworkSvg || artworkSvg;
  return (
    <svg viewBox="0 0 3000 3500" role="img" aria-label="T-shirt SVG mockup" className="h-full w-full" preserveAspectRatio="xMidYMid meet">
      <image
        href={EDITOR_TSHIRT_MOCKUP_SVG_URL}
        onError={(event) => event.currentTarget.setAttribute("href", EDITOR_TSHIRT_MOCKUP_SVG_FALLBACK)}
        x="0" y="0" width="3000" height="3500" preserveAspectRatio="xMidYMid meet"
      />
      <defs>
        {(Object.keys(PANEL_PATHS) as MockupPanelId[]).map((panel) => (
          <clipPath id={`editor-mockup-clip-${panel}`} key={`clip-${panel}`}>
            <path d={PANEL_PATHS[panel]} />
          </clipPath>
        ))}
        <pattern id="editor-mockup-grid" width="300" height="350" patternUnits="userSpaceOnUse">
          <path d="M 300 0 L 0 0 0 350" fill="none" stroke="#3d84b8" strokeOpacity="0.48" strokeWidth="8" />
        </pattern>
      </defs>
      {(Object.keys(PANEL_PATHS) as MockupPanelId[]).map((panel) => (
        <g key={`panel-overlay-${panel}`} clipPath={`url(#editor-mockup-clip-${panel})`} pointerEvents="none">
          {placedArtworkSvg && placement?.panel === panel && (
            <g transform={`translate(${placement.offsetX} ${placement.offsetY}) ${PANEL_ARTWORK_TRANSFORMS[panel]}`}>
              <rect
                x="0"
                y="0"
                width="1000"
                height="1200"
                fill="transparent"
                pointerEvents="all"
                data-editor-mockup-artwork-hit="true"
                onPointerDown={onPlacementPointerDown}
                onPointerMove={onPlacementPointerMove}
                onPointerUp={onPlacementPointerUp}
                onPointerCancel={onPlacementPointerUp}
                onLostPointerCapture={onPlacementPointerUp}
              />
              <g dangerouslySetInnerHTML={{ __html: placedArtworkSvg }} />
            </g>
          )}
          {showGrid && <path d={PANEL_PATHS[panel]} fill="url(#editor-mockup-grid)" stroke="#3d84b8" strokeOpacity="0.7" strokeWidth="8" />}
        </g>
      ))}
    </svg>
  );
}

function TShirtFace({ face, placement }: { face: ShirtFace; placement?: MockupArtworkPlacement | null }) {
  const gradientId = `editor-shirt-fabric-${face}`;
  const facePanel: MockupPanelId = face === "front" ? "front-body" : "back-body";
  const placedArtworkSvg = placement?.artworkSvg;
  const panelClipId = `editor-connected-shirt-${face}-clip`;
  const artworkTransform = placement?.panel === facePanel
    ? `translate(${275 + placement.offsetX * 0.18} ${180 + placement.offsetY * 0.18}) scale(0.46 0.68)`
    : placement?.panel === "left-sleeve"
      ? `translate(${90 + placement.offsetX * 0.18} ${175 + placement.offsetY * 0.18}) scale(0.25 0.23)`
      : placement?.panel === "right-sleeve"
        ? `translate(${655 + placement.offsetX * 0.18} ${175 + placement.offsetY * 0.18}) scale(0.25 0.23)`
        : null;
  return (
    <svg viewBox="0 0 1000 1200" role="img" aria-label={`${face === "front" ? "Front" : "Back"} connected T-shirt panels`} className="h-full w-full">
      <defs>
        <linearGradient id={gradientId} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#f7f8f9" /><stop offset="0.5" stopColor="#d8dde1" /><stop offset="1" stopColor="#aab2b8" /></linearGradient>
        <clipPath id={panelClipId}>
          {placement?.panel === "left-sleeve" && <path d={LEFT_SLEEVE_PATH} />}
          {placement?.panel === "right-sleeve" && <path d={RIGHT_SLEEVE_PATH} />}
          {placement?.panel === facePanel && <path d={TORSO_PATH} />}
        </clipPath>
      </defs>
      <g data-source-panel={SOURCE_PANEL_IDS[2]}><path d={LEFT_SLEEVE_PATH} fill={`url(#${gradientId})`} stroke="#7c8790" strokeWidth="7" strokeLinejoin="round" /></g>
      <g data-source-panel={SOURCE_PANEL_IDS[3]}><path d={RIGHT_SLEEVE_PATH} fill={`url(#${gradientId})`} stroke="#7c8790" strokeWidth="7" strokeLinejoin="round" /></g>
      <g data-source-panel={face === "front" ? SOURCE_PANEL_IDS[0] : SOURCE_PANEL_IDS[1]}><path d={TORSO_PATH} fill={`url(#${gradientId})`} stroke="#7c8790" strokeWidth="7" strokeLinejoin="round" /></g>
      {placedArtworkSvg && artworkTransform && <g clipPath={`url(#${panelClipId})`} transform={artworkTransform} data-editor-3d-connected-artwork="true"><g dangerouslySetInnerHTML={{ __html: placedArtworkSvg }} /></g>}
      <path d="M270 135 L270 1090 M730 135 L730 1090" fill="none" stroke="#8d979e" strokeWidth="4" opacity=".55" />
      <path d="M178 438 L270 378 M822 438 L730 378" fill="none" stroke="#879198" strokeWidth="5" opacity=".8" />
      <path d={face === "front" ? FRONT_NECK_PATH : BACK_NECK_PATH} fill="none" stroke="#879198" strokeWidth="9" strokeLinecap="round" opacity=".85" />
      <path d="M130 292 L178 438 M870 292 L822 438" fill="none" stroke="#9aa3a9" strokeWidth="5" opacity=".6" />
    </svg>
  );
}

function GLBGarmentSurface({ rotation, onError }: { rotation: number; onError: () => void }) {
  const hostRef = useRef<HTMLDivElement>(null);
  const rotationRef = useRef(rotation);
  rotationRef.current = rotation;

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    let disposed = false;
    const scene = new THREE.Scene();
    scene.background = new THREE.Color("#f7f8fa");
    const camera = new THREE.PerspectiveCamera(28, 1, 0.01, 100);
    camera.position.set(0, 0.1, 3.2);
    camera.lookAt(0, 0, 0);
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    host.appendChild(renderer.domElement);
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
    scene.add(garment);
    const loader = new GLTFLoader();
    const load = (url: string, allowFallback: boolean) => loader.load(url, (gltf) => {
      if (disposed) return;
      const model = gltf.scene;
      model.traverse((object) => {
        if (!(object instanceof THREE.Mesh)) return;
        object.castShadow = true;
        object.receiveShadow = true;
        const materials = Array.isArray(object.material) ? object.material : [object.material];
        materials.forEach((material) => {
          if (material instanceof THREE.MeshStandardMaterial) {
            // Keep the generated fabric texture's folds/normal map, but tint the garment to
            // the same source colour as the SVG cutting panels.
            material.color.set(SVG_MOCKUP_COLOR);
            material.roughness = Math.max(material.roughness, 0.72);
            material.metalness = Math.min(material.metalness, 0.04);
          }
        });
      });
      const bounds = new THREE.Box3().setFromObject(model);
      const size = bounds.getSize(new THREE.Vector3());
      const center = bounds.getCenter(new THREE.Vector3());
      const scale = 1.35 / Math.max(size.x, size.y, size.z, 0.001);
      model.scale.setScalar(scale);
      model.position.set(-center.x * scale, -center.y * scale, -center.z * scale);
      garment.add(model);
      // Fit the full garment inside the Canvas-matching 5:6 preview card. Using the bounding sphere rather than
      // a fixed camera distance prevents the collar and hem from being cropped at any rotation.
      model.updateMatrixWorld(true);
      const fittedBounds = new THREE.Box3().setFromObject(model);
      const fittedSphere = fittedBounds.getBoundingSphere(new THREE.Sphere());
      const verticalFov = THREE.MathUtils.degToRad(camera.fov);
      const fitDistance = (fittedSphere.radius / Math.sin(verticalFov / 2)) * 1.2;
      camera.position.set(0, fittedSphere.center.y, Math.max(fitDistance, 2.2));
      camera.lookAt(fittedSphere.center);
    }, undefined, () => {
      if (disposed) return;
      if (allowFallback) load(EDITOR_TSHIRT_MODEL_FALLBACK, false);
      else onError();
    });
    load(EDITOR_TSHIRT_MODEL_URL, true);

    const resize = () => {
      if (!host) return;
      const rect = host.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      camera.aspect = rect.width / rect.height;
      camera.updateProjectionMatrix();
      renderer.setSize(rect.width, rect.height, false);
    };
    const observer = new ResizeObserver(resize);
    observer.observe(host);
    resize();
    let frame = 0;
    const animate = () => {
      if (disposed) return;
      garment.rotation.y = THREE.MathUtils.degToRad(rotationRef.current);
      renderer.render(scene, camera);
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
    };
  }, [onError]);

  return <div ref={hostRef} className="absolute inset-0" data-editor-glb-viewer="true" />;
}

function ThreeDPreview({ rotation, onModelError, artworkSvg, placement }: { rotation: number; onModelError: () => void; artworkSvg?: string; placement?: MockupArtworkPlacement | null }) {
  if (placement?.artworkSvg) {
    return (
      <div className="absolute inset-2 overflow-hidden rounded-lg border border-slate-200 bg-[#f7f8fa] [perspective:900px]" data-editor-mockup-3d-surface="true" data-editor-mockup-panel-source={SOURCE_PANEL_IDS.join(",")} data-editor-3d-placement-mode="connected-svg">
        <div className="relative h-full w-full [transform-style:preserve-3d]" style={{ transform: `rotateX(-7deg) rotateY(${rotation}deg)` }}>
          <div className="absolute inset-0 [backface-visibility:hidden] [transform:translateZ(10px)]"><TShirtFace face="front" placement={placement} /></div>
          <div className="absolute inset-0 [backface-visibility:hidden] [transform:rotateY(180deg) translateZ(10px)]"><TShirtFace face="back" placement={placement} /></div>
        </div>
      </div>
    );
  }
  const offsetX = (placement?.offsetX ?? 0) * 0.5;
  const offsetY = (placement?.offsetY ?? 0) * 0.35;
  const artworkTransform = placement?.panel === "left-sleeve"
    ? `translate(${70 + offsetX} ${365 + offsetY}) scale(0.24 0.18)`
    : placement?.panel === "right-sleeve"
      ? `translate(${690 + offsetX} ${365 + offsetY}) scale(0.24 0.18)`
      : `translate(${200 + offsetX} ${270 + offsetY}) scale(0.6 0.45)`;
  return (
    <div className="absolute inset-2 overflow-hidden rounded-lg border border-slate-200 bg-[#f7f8fa]" data-editor-mockup-3d-surface="true" data-editor-mockup-panel-source={SOURCE_PANEL_IDS.join(",")}>
      <GLBGarmentSurface rotation={rotation} onError={onModelError} />
      {artworkSvg && placement && (
        <svg viewBox="0 0 1000 1200" aria-hidden="true" className="pointer-events-none absolute inset-0 z-10 h-full w-full" style={{ transform: `rotateY(${rotation}deg)`, transformOrigin: "center" }}>
          <g transform={artworkTransform} dangerouslySetInnerHTML={{ __html: artworkSvg }} />
        </svg>
      )}
    </div>
  );
}

export default function EditorMockupPreview({ mode = "2d", artworkSvg, showGrid = false, placement = null, onPlacementPointerDown, onPlacementPointerMove, onPlacementPointerUp }: { mode?: "2d" | "3d"; artworkSvg?: string; showGrid?: boolean; placement?: MockupArtworkPlacement | null; onPlacementPointerDown?: PlacementPointerHandler; onPlacementPointerMove?: PlacementPointerHandler; onPlacementPointerUp?: PlacementPointerHandler }) {
  const show3D = mode === "3d";
  const [rotation, setRotation] = useState(18);
  const [modelFailed, setModelFailed] = useState(false);
  const rotationDragRef = useRef<RotationDrag | null>(null);
  const handleModelError = useCallback(() => setModelFailed(true), []);

  function startRotationDrag(event: ReactPointerEvent<HTMLDivElement>) {
    if (event.button !== 0 || !event.isPrimary) return;
    event.preventDefault();
    event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
    rotationDragRef.current = { pointerId: event.pointerId, startX: event.clientX, startRotation: rotation };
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
        <span>{show3D ? (modelFailed ? "3D Mockup · SVG fallback" : "3D Mockup · GLB garment") : "SVG Mockup"}</span>
        {show3D && <span aria-live="polite">{Math.round(rotation)}°</span>}
      </div>
      <div className="relative overflow-visible">
        <div className="relative aspect-[5/6] w-full overflow-hidden rounded-lg border border-border bg-white shadow-sm" data-editor-mockup-view={show3D ? "3d" : "svg"}>
          {show3D && !modelFailed ? (
            <div className="absolute inset-0 cursor-grab touch-none active:cursor-grabbing" onPointerDown={startRotationDrag} onPointerMove={moveRotationDrag} onPointerUp={endRotationDrag} onPointerCancel={endRotationDrag} onLostPointerCapture={endRotationDrag} data-editor-mockup-interactive="true">
              <ThreeDPreview rotation={rotation} onModelError={handleModelError} artworkSvg={artworkSvg} placement={placement} />
            </div>
          ) : show3D ? (
            <div className="absolute inset-2 flex items-center justify-center [perspective:900px]" data-editor-mockup-interactive="true">
              <div className="relative h-[94%] w-[92%] [transform-style:preserve-3d]" style={{ transform: `rotateX(-7deg) rotateY(${rotation}deg)` }} data-editor-mockup-3d-surface="fallback" data-editor-mockup-panel-source={SOURCE_PANEL_IDS.join(",")}>
                <div className="absolute inset-0 overflow-hidden rounded-[18%] border border-white/60 bg-[#c7cdd1] shadow-[0_28px_38px_rgba(38,48,57,0.3)] [backface-visibility:hidden] [transform:translateZ(10px)]"><TShirtFace face="front" /></div>
                <div className="absolute inset-0 overflow-hidden rounded-[18%] border border-white/50 bg-[#b8c0c5] shadow-[0_28px_38px_rgba(38,48,57,0.22)] [backface-visibility:hidden] [transform:rotateY(180deg) translateZ(10px)]"><TShirtFace face="back" /></div>
              </div>
            </div>
          ) : (
            <div className="absolute inset-2 overflow-hidden rounded-md" data-editor-mockup-2d="true"><MockupSvgSurface artworkSvg={artworkSvg} showGrid={showGrid} placement={placement} onPlacementPointerDown={onPlacementPointerDown} onPlacementPointerMove={onPlacementPointerMove} onPlacementPointerUp={onPlacementPointerUp} /></div>
          )}
        </div>
      </div>
      {show3D && (
        <label className="mt-2 flex items-center gap-2 px-1 text-[10px] text-text-secondary"><span>Rotate</span><input aria-label="3D mockup rotation" type="range" min={0} max={360} step={1} value={rotation} onChange={(event) => setRotation(Number(event.target.value))} className="min-w-0 flex-1 accent-emerald-500" /><span className="w-8 text-right tabular-nums">{Math.round(rotation)}°</span></label>
      )}
    </div>
  );
}
