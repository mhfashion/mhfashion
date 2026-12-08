"use client";

import { useId } from "react";
import {
  GARMENT_LIGHT,
  garmentPalette,
  garmentZones,
  zoneStrokes,
  type GarmentComponent,
} from "@/lib/garment-appearance";

type Props = {
  components: GarmentComponent[];
  color: string;
  /** 0 renders the flat fill only; 1 is the full fabric, wrinkle and lighting pass. */
  realism?: number;
  contactShadow?: boolean;
  /** `overlay` keeps an existing SVG image underneath and only adds the shading passes. */
  mode?: "fill" | "overlay";
  /** Clips the whole pass to this path (the print area for the artwork shading pass). */
  printAreaPath?: string;
};

/**
 * Draws the garment from its original paths and layers fabric grain, knit, wrinkle and lighting
 * passes on top. The paths are never rewritten: every pass is clipped to the component's own
 * outline, so the editable SVG geometry stays the source of truth.
 */
export default function GarmentRealisticLayer({ components, color, realism = 1, contactShadow = true, mode = "fill", printAreaPath }: Props) {
  const rawId = useId();
  const uid = `garment-${rawId.replace(/[^a-zA-Z0-9_-]/g, "")}`;
  const palette = garmentPalette(color);
  const strength = Math.min(1, Math.max(0, realism));
  const shade = palette.shade;

  return (
    <g data-garment-realistic="true" pointerEvents="none">
      <defs>
        <filter id={`${uid}-grain`} x="-5%" y="-5%" width="110%" height="110%" colorInterpolationFilters="sRGB">
          <feTurbulence type="fractalNoise" baseFrequency="0.055" numOctaves="3" seed="11" result="noise" />
          <feColorMatrix in="noise" type="saturate" values="0" result="mono" />
          <feComponentTransfer in="mono" result="soft">
            <feFuncA type="linear" slope="0.5" intercept="0" />
          </feComponentTransfer>
          <feComposite in="soft" in2="SourceGraphic" operator="in" />
        </filter>
        <filter id={`${uid}-blur`} x="-25%" y="-25%" width="150%" height="150%">
          <feGaussianBlur stdDeviation="9" />
        </filter>
        <filter id={`${uid}-warp`} x="-15%" y="-15%" width="130%" height="130%">
          <feTurbulence type="fractalNoise" baseFrequency="0.004 0.009" numOctaves="2" seed="5" result="field" />
          <feDisplacementMap in="SourceGraphic" in2="field" scale="36" xChannelSelector="R" yChannelSelector="G" />
        </filter>
        {printAreaPath ? (
          <clipPath id={`${uid}-clip`}>
            <path d={printAreaPath} />
          </clipPath>
        ) : null}
        <pattern id={`${uid}-knit`} width="40" height="34" patternUnits="userSpaceOnUse">
          <path d="M0 5 L20 29 L40 5" fill="none" stroke="#000000" strokeOpacity="0.05" strokeWidth="4" />
          <path d="M0 15 L20 39 L40 15" fill="none" stroke="#ffffff" strokeOpacity="0.03" strokeWidth="3" />
        </pattern>
      </defs>

      <g clipPath={printAreaPath ? `url(#${uid}-clip)` : undefined}>
      {contactShadow && components.filter((component) => component.role === "body").map((component) => {
        const { bounds } = component;
        return (
          <ellipse
            key={`${component.id}-contact`}
            cx={bounds.x + bounds.width / 2}
            cy={bounds.y + bounds.height + 16}
            rx={bounds.width * 0.42}
            ry={Math.max(16, bounds.height * 0.02)}
            fill="#000000"
            opacity={0.16 * strength}
            filter={`url(#${uid}-blur)`}
          />
        );
      })}

      {components.map((component) => {
        const { id, path, role, bounds } = component;
        const { x, y, width, height } = bounds;
        const clipId = `${uid}-${id}-clip`;
        const volumeId = `${uid}-${id}-volume`;
        const sheenId = `${uid}-${id}-sheen`;
        const sidesId = `${uid}-${id}-sides`;
        const hemId = `${uid}-${id}-hem`;
        const rimId = `${uid}-${id}-rim`;
        const zones = garmentZones(role, bounds);

        return (
          <g key={id} data-garment-component={id} data-garment-role={role}>
            <defs>
              <clipPath id={clipId}>
                <path d={path} />
              </clipPath>
              <linearGradient id={volumeId} gradientUnits="userSpaceOnUse" x1={x + width * GARMENT_LIGHT.key.x} y1={y + height * GARMENT_LIGHT.key.y} x2={x + width * GARMENT_LIGHT.fill.x} y2={y + height * GARMENT_LIGHT.fill.y}>
                <stop offset="0%" stopColor={palette.highlight} stopOpacity={0.55 * strength} />
                <stop offset="38%" stopColor={palette.base} stopOpacity="0" />
                <stop offset="76%" stopColor={palette.shadow} stopOpacity={0.42 * strength * shade} />
                <stop offset="100%" stopColor={palette.deep} stopOpacity={0.58 * strength * shade} />
              </linearGradient>
              <radialGradient id={sheenId} gradientUnits="userSpaceOnUse" cx={x + width * 0.4} cy={y + height * 0.26} r={Math.max(width, height) * 0.55}>
                <stop offset="0%" stopColor={palette.rim} stopOpacity={0.28 * strength} />
                <stop offset="55%" stopColor={palette.rim} stopOpacity={0.06 * strength} />
                <stop offset="100%" stopColor={palette.rim} stopOpacity="0" />
              </radialGradient>
              <linearGradient id={sidesId} gradientUnits="userSpaceOnUse" x1={x} y1={y} x2={x + width} y2={y}>
                <stop offset="0%" stopColor={palette.deep} stopOpacity={0.34 * strength * shade} />
                <stop offset="16%" stopColor={palette.deep} stopOpacity="0" />
                <stop offset="84%" stopColor={palette.deep} stopOpacity="0" />
                <stop offset="100%" stopColor={palette.deep} stopOpacity={0.34 * strength * shade} />
              </linearGradient>
              <linearGradient id={hemId} gradientUnits="userSpaceOnUse" x1={x} y1={y + height * 0.82} x2={x} y2={y + height}>
                <stop offset="0%" stopColor={palette.deep} stopOpacity="0" />
                <stop offset="100%" stopColor={palette.deep} stopOpacity={0.4 * strength * shade} />
              </linearGradient>
              <linearGradient id={rimId} gradientUnits="userSpaceOnUse" x1={x + width * 0.1} y1={y} x2={x + width * 0.7} y2={y + height * 0.7}>
                <stop offset="0%" stopColor="#ffffff" stopOpacity={0.75 * strength} />
                <stop offset="45%" stopColor="#ffffff" stopOpacity={0.1 * strength} />
                <stop offset="100%" stopColor="#ffffff" stopOpacity="0" />
              </linearGradient>
            </defs>

            <g clipPath={`url(#${clipId})`}>
              {mode === "fill" ? (
                <path d={path} fill={palette.base} stroke={palette.deep} strokeWidth={3} strokeOpacity={0.55} />
              ) : null}
              <rect x={x} y={y} width={width} height={height} fill={`url(#${volumeId})`} />
              <rect x={x} y={y} width={width} height={height} fill={`url(#${sidesId})`} />
              <rect x={x} y={y + height * 0.82} width={width} height={height * 0.18} fill={`url(#${hemId})`} />
              <ellipse cx={x + width * 0.4} cy={y + height * 0.26} rx={width * 0.5} ry={height * 0.3} fill={`url(#${sheenId})`} />
              <rect x={x} y={y} width={width} height={height} fill={`url(#${uid}-knit)`} opacity={0.5 * strength} />
              <rect x={x} y={y} width={width} height={height} filter={`url(#${uid}-grain)`} opacity={0.32 * strength} style={{ mixBlendMode: "overlay" }} />
              <g filter={`url(#${uid}-warp)`}>
                {zones.map((zone) => {
                  const [shadowStroke, highlightStroke] = zoneStrokes(zone);
                  return (
                    <g key={zone.id} data-garment-zone={zone.kind}>
                      <path d={shadowStroke.d} fill="none" stroke={palette.deep} strokeWidth={shadowStroke.width} strokeOpacity={shadowStroke.opacity * strength} strokeLinecap="round" filter={`url(#${uid}-blur)`} />
                      <path d={highlightStroke.d} fill="none" stroke={palette.rim} strokeWidth={highlightStroke.width} strokeOpacity={highlightStroke.opacity * strength} strokeLinecap="round" filter={`url(#${uid}-blur)`} />
                    </g>
                  );
                })}
              </g>
              {role === "body" && (
                <ellipse cx={x + width * 0.5} cy={y + height * 0.045} rx={width * 0.24} ry={height * 0.035} fill={palette.deep} opacity={0.16 * strength * shade} filter={`url(#${uid}-blur)`} />
              )}
              <path d={path} fill="none" stroke={palette.deep} strokeWidth={22} strokeOpacity={0.46 * strength * shade} filter={`url(#${uid}-blur)`} />
              <path d={path} fill="none" stroke={`url(#${rimId})`} strokeWidth={7} strokeOpacity={0.55 * strength} filter={`url(#${uid}-blur)`} />
            </g>
          </g>
        );
      })}
      </g>
    </g>
  );
}
