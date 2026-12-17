import { useEffect, useMemo, useState } from "react";

import type { EditorMockupDefinition } from "./editor-mockups";
import { mergeSvgMockupConfig, parseSvgMockup, type SvgMockupReading } from "./svg-mockup";

/**
 * The parsed mockup SVG, shared by the canvas and the mockup card. The print canvas needs the
 * print areas the SVG declares (a phone's print area is the whole surface), and the card needs the
 * same panels, so both read one reading instead of parsing the file twice and disagreeing.
 */
const readings = new Map<string, SvgMockupReading>();
const pending = new Map<string, Promise<SvgMockupReading | null>>();

function readMockupSvg(url: string): Promise<SvgMockupReading | null> {
  const cached = readings.get(url);
  if (cached) return Promise.resolve(cached);
  const inFlight = pending.get(url);
  if (inFlight) return inFlight;
  // A public R2 object is readable as an image but not always CORS-readable as text; the app's
  // allow-listed proxy returns the same SVG bytes on this origin.
  const target = /^https?:/i.test(url) ? `/api/image-proxy?url=${encodeURIComponent(url)}` : url;
  const request = fetch(target)
    .then((response) => (response.ok ? response.text() : Promise.reject(new Error(String(response.status)))))
    .then((text) => {
      const reading = parseSvgMockup(text);
      readings.set(url, reading);
      return reading;
    })
    .catch(() => null)
    .finally(() => pending.delete(url));
  pending.set(url, request);
  return request;
}

export function useEditorMockupConfig(config: EditorMockupDefinition): EditorMockupDefinition {
  const [loaded, setLoaded] = useState<Record<string, SvgMockupReading>>(() => Object.fromEntries(readings));
  const url = config.svgUrl;
  const reading = loaded[url] ?? readings.get(url) ?? null;
  useEffect(() => {
    if (!url || readings.has(url)) return;
    let cancelled = false;
    void readMockupSvg(url).then((next) => {
      if (cancelled || !next) return;
      setLoaded((current) => (current[url] === next ? current : { ...current, [url]: next }));
    });
    return () => { cancelled = true; };
  }, [url]);
  return useMemo(() => mergeSvgMockupConfig(config, reading), [config, reading]);
}
