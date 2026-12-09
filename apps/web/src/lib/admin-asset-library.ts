/**
 * One reader for the asset catalogues (`/api/assets/<kind>`), so the Fonts, Brush and Pattern screens do
 * not each grow their own fetch. Fonts answer `{ fonts, skipped }`; every other kind answers the catalogue
 * itself (`{ items, issues }`). A shop with no bucket bound answers an empty catalogue, not an error, so
 * the screen falls back to the built-in shelf and says why.
 */

export type AssetLibraryIssue = { key: string; reason: string };

export type AssetLibrary<T> = {
  /** The bucket answered with entries. */
  connected: boolean;
  items: T[];
  issues: AssetLibraryIssue[];
};

type SkippedEntry = string | { slug?: string; reason?: string };

type CatalogueBody<T> = {
  items?: T[];
  issues?: AssetLibraryIssue[];
  fonts?: T[];
  /** The font route reports a dropped manifest entry as `{ slug, reason }`, not as a bare key. */
  skipped?: SkippedEntry[];
};

export async function readAssetLibrary<T>(kind: string): Promise<AssetLibrary<T>> {
  try {
    const response = await fetch(`/api/assets/${kind}`, { headers: { accept: "application/json" } });
    if (!response.ok) return { connected: false, items: [], issues: [] };
    const body = (await response.json()) as CatalogueBody<T>;
    const items = body.items ?? body.fonts ?? [];
    const issues = body.issues ?? (body.skipped ?? []).map((entry) => (
      typeof entry === "string"
        ? { key: entry, reason: "not usable" }
        : { key: entry.slug ?? "manifest entry", reason: entry.reason ?? "not usable" }
    ));
    return { connected: true, items, issues };
  } catch {
    return { connected: false, items: [], issues: [] };
  }
}
