"use client";

import { useEffect, useState } from "react";
import { Grid2x2 } from "lucide-react";
import AdminShell from "@/components/admin/AdminShell";
import { AdminBadge, AdminCard, AdminCardHeader, AdminEmpty, AdminStat } from "@/components/admin/AdminUi";
import { readAssetLibrary, type AssetLibrary } from "@/lib/admin-asset-library";
import type { CataloguePattern } from "@/lib/asset-catalogue";
import { MH_PATTERN_LIBRARY } from "@/lib/editor-pattern-library";

/**
 * The pattern shelf. The nine built-in patterns are the editor's own (`MH_PATTERN_LIBRARY`, which the Edit
 * sidebar's Elements tab paints) and are shown as the real `d` strings, so the preview cannot drift from
 * what the editor draws. Hosted patterns are `patterns/<slug>/pattern.svg` + meta.json.
 */
export default function AdminPatterns() {
  const [library, setLibrary] = useState<AssetLibrary<CataloguePattern> | null>(null);

  useEffect(() => {
    let cancelled = false;
    void readAssetLibrary<CataloguePattern>("patterns").then((result) => {
      if (!cancelled) setLibrary(result);
    });
    return () => { cancelled = true; };
  }, []);

  const hosted = library?.items ?? [];

  return (
    <AdminShell
      active="patterns"
      title="Pattern"
      description="What the editor can fill a shape with: the built-in tiles, and the patterns uploaded to the bucket."
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <AdminStat label="Built-in patterns" value={String(MH_PATTERN_LIBRARY.length)} hint="Shipped with the editor" />
        <AdminStat label="Hosted patterns" value={library === null ? "…" : String(hosted.length)} hint="patterns/<slug>/pattern.svg" />
      </div>

      <AdminCard>
        <AdminCardHeader
          title="Built-in patterns"
          description="Each tile is drawn from the same paths the editor inserts, inside the 1000 × 1200 artwork space."
        />
        <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-4" data-pattern-tiles>
          {MH_PATTERN_LIBRARY.map((pattern) => (
            <li key={pattern.id} data-pattern-tile={pattern.id} className="rounded-xl border border-[#e6e9ed] bg-white p-2">
              <span className="flex h-24 items-center justify-center overflow-hidden rounded-lg bg-[#f8f9fb]">
                <svg viewBox="0 0 1000 1200" className="h-full w-full" aria-hidden="true">
                  {pattern.paths.map((path, index) => (
                    <path
                      key={`${path.d}-${index}`}
                      d={path.d}
                      fill={path.fill ?? "none"}
                      stroke={path.stroke ?? "none"}
                      strokeWidth={path.strokeWidth ?? 0}
                    />
                  ))}
                </svg>
              </span>
              <span className="mt-1.5 block truncate text-[10px] font-bold text-[#202733]">{pattern.name}</span>
            </li>
          ))}
        </ul>
      </AdminCard>

      <AdminCard>
        <AdminCardHeader
          title="Hosted patterns"
          description="patterns/<slug>/pattern.svg plus meta.json (name, Myanmar name, ink). A pattern becomes a shape layer, so it stays movable and scalable."
        />
        {library === null ? (
          <p className="py-3 text-[11px] text-[#7b8794]" data-patterns-loading>Reading the bucket catalogue…</p>
        ) : hosted.length === 0 ? (
          <AdminEmpty
            title="No hosted pattern yet"
            description={library.connected
              ? "The bucket answered with no pattern. Upload patterns/<slug>/pattern.svg and its meta.json, then rebuild the catalogue."
              : "The asset bucket is not bound in this environment, so the editor offers its built-in tiles only."}
          />
        ) : (
          <ul className="divide-y divide-[#eef0f3]" data-pattern-rows>
            {hosted.map((pattern) => (
              <li key={pattern.slug} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                <span className="min-w-0">
                  <span className="block truncate text-[12px] font-bold text-[#202733]">
                    {pattern.name}{pattern.nameMy ? ` · ${pattern.nameMy}` : ""}
                  </span>
                  <span className="block text-[9px] text-[#7b8794]">{pattern.slug} · {pattern.file}</span>
                </span>
                <span className="flex flex-wrap items-center gap-1">
                  <AdminBadge tone="slate">{pattern.ink}</AdminBadge>
                  {pattern.tags.map((tag) => <AdminBadge key={tag} tone="green">{tag}</AdminBadge>)}
                </span>
              </li>
            ))}
          </ul>
        )}
        {library?.issues.length ? (
          <ul className="mt-2 space-y-1 rounded-lg bg-[#fff8ec] px-3 py-2 text-[10px] text-[#8a6116]" data-pattern-issues>
            {library.issues.map((issue) => <li key={issue.key}>{issue.key}: {issue.reason}</li>)}
          </ul>
        ) : null}
      </AdminCard>

      <AdminCard>
        <AdminCardHeader title="Where a pattern is used" />
        <p className="flex items-start gap-2 text-[11px] leading-relaxed text-[#5c6873]">
          <Grid2x2 size={14} className="mt-0.5 shrink-0 text-[#3f8c22]" />
          In the editor, open the Edit sidebar and choose Elements: the pattern tiles insert a shape layer,
          which can then be moved, scaled, rotated and filled like any other shape.
        </p>
      </AdminCard>
    </AdminShell>
  );
}
