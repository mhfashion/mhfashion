"use client";

import { useEffect, useState } from "react";
import { Type } from "lucide-react";
import AdminShell from "@/components/admin/AdminShell";
import { AdminBadge, AdminCard, AdminCardHeader, AdminEmpty, AdminStat } from "@/components/admin/AdminUi";
import { readAssetLibrary, type AssetLibrary } from "@/lib/admin-asset-library";
import { EDITOR_SYSTEM_FONTS, FONT_MANIFEST_PATH } from "@/lib/editor-fonts";
import type { EditorFontEntry } from "@/lib/editor-fonts";

/**
 * The fonts the editor can use. Hosted fonts live in the asset bucket (`fonts/<slug>/meta.json` plus its
 * woff2 files) and reach the picker through the manifest; until the bucket is bound the screen shows the
 * system shelf the editor falls back to, and says so instead of pretending the shelf is empty.
 */
export default function AdminFonts() {
  const [library, setLibrary] = useState<AssetLibrary<EditorFontEntry> | null>(null);

  useEffect(() => {
    let cancelled = false;
    void readAssetLibrary<EditorFontEntry>("fonts").then((result) => {
      if (!cancelled) setLibrary(result);
    });
    return () => { cancelled = true; };
  }, []);

  const hosted = library?.items ?? [];
  const weights = hosted.reduce((total, font) => total + Math.max(1, font.files?.length ?? 1), 0);

  return (
    <AdminShell
      active="fonts"
      title="Fonts"
      description="What the editor's font picker offers: hosted families from the asset bucket, and the system shelf it falls back to."
    >
      <div className="grid gap-3 sm:grid-cols-3">
        <AdminStat label="Hosted fonts" value={library === null ? "…" : String(hosted.length)} hint="Read from the bucket catalogue" />
        <AdminStat label="Files" value={library === null ? "…" : String(weights)} hint="One per weight" />
        <AdminStat label="System fonts" value={String(EDITOR_SYSTEM_FONTS.length)} hint="Always available" />
      </div>

      <AdminCard>
        <AdminCardHeader
          title="Hosted fonts"
          description={`Each family is a folder: fonts/<slug>/meta.json plus one .woff2 per weight. The picker reads ${FONT_MANIFEST_PATH}.`}
        />
        {library === null ? (
          <p className="py-3 text-[11px] text-[#7b8794]" data-fonts-loading>Reading the bucket catalogue…</p>
        ) : hosted.length === 0 ? (
          <AdminEmpty
            title="No hosted font yet"
            description={library.connected
              ? "The bucket answered with no font. Upload fonts/<slug>/meta.json and its woff2 files, then rebuild the catalogue."
              : "The asset bucket is not bound in this environment, so the editor uses its system shelf. Upload to fonts/<slug>/ and the family appears here."}
          />
        ) : (
          <ul className="divide-y divide-[#eef0f3]" data-font-rows>
            {hosted.map((font) => (
              <li key={font.slug} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                <span className="min-w-0">
                  <span className="block truncate text-[12px] font-bold text-[#202733]">{font.name}</span>
                  <span className="block text-[9px] text-[#7b8794]">
                    {font.slug} · {font.shelf} · {font.licence?.name ?? "no licence"} · {font.enabled === false ? "disabled" : "in the picker"}
                  </span>
                </span>
                <span className="flex flex-wrap items-center gap-1">
                  {(font.files ?? []).map((file) => (
                    <AdminBadge key={file.file} tone="slate">{file.weight}{file.style === "italic" ? " italic" : ""}</AdminBadge>
                  ))}
                </span>
              </li>
            ))}
          </ul>
        )}
        {library?.issues.length ? (
          <ul className="mt-2 space-y-1 rounded-lg bg-[#fff8ec] px-3 py-2 text-[10px] text-[#8a6116]" data-font-issues>
            {library.issues.map((issue) => <li key={issue.key}>{issue.key}: {issue.reason}</li>)}
          </ul>
        ) : null}
      </AdminCard>

      <AdminCard>
        <AdminCardHeader
          title="System shelf"
          description="Shipped with the editor. A hosted family is added beside these, never instead of them."
        />
        <ul className="flex flex-wrap gap-1.5" data-font-system>
          {EDITOR_SYSTEM_FONTS.map((font) => (
            <li key={font} className="flex items-center gap-1.5 rounded-full bg-[#f2f5f8] px-2.5 py-1 text-[10px] font-semibold text-[#3f4a56]">
              <Type size={11} /> {font}
            </li>
          ))}
        </ul>
      </AdminCard>
    </AdminShell>
  );
}
