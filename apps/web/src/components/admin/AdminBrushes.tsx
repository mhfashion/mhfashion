"use client";

import { useEffect, useState } from "react";
import { Paintbrush } from "lucide-react";
import AdminShell from "@/components/admin/AdminShell";
import { AdminBadge, AdminCard, AdminCardHeader, AdminEmpty, AdminStat } from "@/components/admin/AdminUi";
import { readAssetLibrary, type AssetLibrary } from "@/lib/admin-asset-library";
import type { CatalogueAsset } from "@/lib/asset-catalogue";
import { EDITOR_BRUSH_PRESETS } from "@/lib/editor-layers";

/**
 * The brush shelf. A brush is a tool the editor draws with, so the built-in presets are the editor's own
 * (`EDITOR_BRUSH_PRESETS`, used by the Adjustments panel's Brush box) and this screen only shows them —
 * it never keeps a second copy of the numbers. Hosted brushes are textures in the bucket
 * (`brushes/<slug>/texture.png` + meta.json), listed here so the shop can see what it has uploaded.
 */
export default function AdminBrushes() {
  const [library, setLibrary] = useState<AssetLibrary<CatalogueAsset> | null>(null);

  useEffect(() => {
    let cancelled = false;
    void readAssetLibrary<CatalogueAsset>("brushes").then((result) => {
      if (!cancelled) setLibrary(result);
    });
    return () => { cancelled = true; };
  }, []);

  const hosted = library?.items ?? [];

  return (
    <AdminShell
      active="brushes"
      title="Brush"
      description="The brush shelf the editor paints with: the built-in presets, and the textures uploaded to the bucket."
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <AdminStat label="Built-in presets" value={String(EDITOR_BRUSH_PRESETS.length)} hint="Shipped with the editor" />
        <AdminStat label="Hosted brushes" value={library === null ? "…" : String(hosted.length)} hint="brushes/<slug>/texture.png" />
      </div>

      <AdminCard>
        <AdminCardHeader
          title="Built-in presets"
          description="The Adjustments panel's Brush box offers exactly these. Change a preset in editor-layers.ts, not here."
        />
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] text-left text-[11px]" data-brush-presets>
            <thead className="text-[9px] uppercase tracking-wide text-[#7b8794]">
              <tr>
                <th className="py-2 pr-3">Brush</th>
                <th className="py-2 pr-3">Tip</th>
                <th className="py-2 pr-3">Size</th>
                <th className="py-2 pr-3">Spacing</th>
                <th className="py-2 pr-3">Opacity</th>
                <th className="py-2 pr-3">Flow</th>
                <th className="py-2">Blend</th>
              </tr>
            </thead>
            <tbody>
              {EDITOR_BRUSH_PRESETS.map((preset) => (
                <tr key={preset.id} data-brush-preset={preset.id} className="border-t border-[#edf0f3]">
                  <td className="py-2 pr-3 font-bold text-[#202733]">{preset.label}</td>
                  <td className="py-2 pr-3 text-[#5c6873]">{preset.settings.shape}</td>
                  <td className="py-2 pr-3 tabular-nums text-[#5c6873]">{preset.settings.size}</td>
                  <td className="py-2 pr-3 tabular-nums text-[#5c6873]">{preset.settings.spacing}</td>
                  <td className="py-2 pr-3 tabular-nums text-[#5c6873]">{Math.round(preset.settings.opacity * 100)}%</td>
                  <td className="py-2 pr-3 tabular-nums text-[#5c6873]">{preset.settings.flow}</td>
                  <td className="py-2 text-[#5c6873]">{preset.settings.blend ?? "normal"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </AdminCard>

      <AdminCard>
        <AdminCardHeader
          title="Hosted brushes"
          description="A texture brush is a folder: brushes/<slug>/texture.png (512 px or less) plus meta.json with a name."
        />
        {library === null ? (
          <p className="py-3 text-[11px] text-[#7b8794]" data-brushes-loading>Reading the bucket catalogue…</p>
        ) : hosted.length === 0 ? (
          <AdminEmpty
            title="No hosted brush yet"
            description={library.connected
              ? "The bucket answered with no brush. Upload brushes/<slug>/texture.png and its meta.json, then rebuild the catalogue."
              : "The asset bucket is not bound in this environment, so the editor offers its built-in presets only."}
          />
        ) : (
          <ul className="divide-y divide-[#eef0f3]" data-brush-rows>
            {hosted.map((brush) => (
              <li key={brush.slug} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                <span className="min-w-0">
                  <span className="block truncate text-[12px] font-bold text-[#202733]">{brush.name}</span>
                  <span className="block text-[9px] text-[#7b8794]">{brush.slug}</span>
                </span>
                <span className="flex flex-wrap items-center gap-1">
                  {brush.files.map((file) => <AdminBadge key={file} tone="slate">{file.split("/").pop()}</AdminBadge>)}
                </span>
              </li>
            ))}
          </ul>
        )}
        {library?.issues.length ? (
          <ul className="mt-2 space-y-1 rounded-lg bg-[#fff8ec] px-3 py-2 text-[10px] text-[#8a6116]" data-brush-issues>
            {library.issues.map((issue) => <li key={issue.key}>{issue.key}: {issue.reason}</li>)}
          </ul>
        ) : null}
      </AdminCard>

      <AdminCard>
        <AdminCardHeader title="Where a brush is used" />
        <p className="flex items-start gap-2 text-[11px] leading-relaxed text-[#5c6873]">
          <Paintbrush size={14} className="mt-0.5 shrink-0 text-[#3f8c22]" />
          Open the editor, choose the Brush tool, then the Brush box in the Adjustments panel: Tip, Size, Opacity,
          Softness, Feather, Spacing, Flow, Smoothing and the jitter controls are all there. A hosted brush
          joins that box once the picker reads the catalogue.
        </p>
      </AdminCard>
    </AdminShell>
  );
}
