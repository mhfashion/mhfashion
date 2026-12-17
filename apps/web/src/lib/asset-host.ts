/**
 * The one allow-list for objects the shop hosts on R2. A proxy route that fetched an arbitrary
 * host would be an SSRF hop, so both the image proxy and the design-SVG route read this.
 */
export function isAllowedAssetHost(hostname: string): boolean {
  const host = hostname.toLowerCase();
  if (host === "picsum.photos" || host === "fastly.picsum.photos") return true;
  if (host.endsWith(".r2.dev")) return true;
  const base = process.env.NEXT_PUBLIC_R2_PUBLIC_URL;
  if (!base) return false;
  try {
    return new URL(base).hostname.toLowerCase() === host;
  } catch {
    return false;
  }
}
