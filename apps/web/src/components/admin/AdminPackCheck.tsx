"use client";

import { useEffect, useState } from "react";
import { AlertTriangle, CheckCircle2, RefreshCw } from "lucide-react";
import AdminShell from "@/components/admin/AdminShell";
import { AdminBadge, AdminButton, AdminCard, AdminCardHeader } from "@/components/admin/AdminUi";

type PackCheckRow = {
  pack: { product: string; family: string; series: string; model: string; file: string; provisional?: string };
  ok: boolean;
  provisional?: string;
  glb?: { magic: boolean; bytes: number; printMesh: string | null; flat: boolean; aspect: number | null; realSizeM: { width: number; height: number } | null };
  mockup?: { aspect: number; source: "svg" | "config" };
  design?: { aspect: number };
  aspectError: { glbVsMockup: number | null; designVsMockup: number | null };
  issues: string[];
  notes: string[];
  urls: { model: string | null; mockup: string | null; design: string | null };
};

type Answer = { source: "listing" | "builtin"; listingError?: string; rows: PackCheckRow[]; issues: string[] };

const percent = (value: number | null) => (value === null || !Number.isFinite(value) ? "—" : `${(value * 100).toFixed(1)} %`);
const mm = (metres: number) => `${(metres * 1000).toFixed(1)} mm`;
const ratio = (value: number | null | undefined) => (typeof value === "number" ? value.toFixed(4) : "—");

function Status({ row }: { row: PackCheckRow }) {
  if (!row.ok) return <AdminBadge tone="red">Issue</AdminBadge>;
  if (row.provisional) return <AdminBadge tone="amber">Provisional</AdminBadge>;
  return <AdminBadge tone="green">OK</AdminBadge>;
}

function Facts({ row }: { row: PackCheckRow }) {
  return (
    <dl className="grid grid-cols-2 gap-x-3 gap-y-1 text-[10px] text-[#5c6673]">
      <dt className="text-[#8c95a1]">Print area</dt>
      <dd>{ratio(row.mockup?.aspect)}</dd>
      <dt className="text-[#8c95a1]">{row.glb?.printMesh ?? "GLB plane"}</dt>
      <dd>{ratio(row.glb?.aspect)}</dd>
      <dt className="text-[#8c95a1]">Aspect error</dt>
      <dd>{percent(row.aspectError.glbVsMockup)}</dd>
      <dt className="text-[#8c95a1]">Design viewBox</dt>
      <dd>{ratio(row.design?.aspect)}</dd>
      <dt className="text-[#8c95a1]">Printed size</dt>
      <dd>{row.glb?.realSizeM ? `${mm(row.glb.realSizeM.width)} × ${mm(row.glb.realSizeM.height)}` : "—"}</dd>
      <dt className="text-[#8c95a1]">GLB</dt>
      <dd>{row.glb ? `${Math.round(row.glb.bytes / 1024)} KB${row.glb.printMesh ? ` · ${row.glb.flat ? "flat" : "not flat"}` : ""}` : "missing"}</dd>
    </dl>
  );
}

function Issues({ row }: { row: PackCheckRow }) {
  if (!row.issues.length && !row.provisional && !row.notes.length) {
    return <p className="text-[10px] text-[#2f8f3c]">The three files agree.</p>;
  }
  return (
    <ul className="space-y-1 text-[10px] text-[#5c6673]">
      {row.provisional ? <li className="text-[#9a6c07]">{row.provisional}</li> : null}
      {row.issues.map((issue) => (
        <li key={issue} className="text-[#c9424a]">{issue}</li>
      ))}
      {(row.notes ?? []).map((note) => (
        <li key={note} className="text-[#8c95a1]">{note}</li>
      ))}
    </ul>
  );
}

/**
 * Read-only pack check: one row per product pack with the measured numbers of its GLB, print-area SVG
 * and design (Doc/GLB-MODELS.md). A table on a desktop, a card per pack on a phone — the numbers are
 * what the owner reads, so both layouts keep every figure.
 */
export default function AdminPackCheck() {
  const [answer, setAnswer] = useState<Answer | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshKey, setRefreshKey] = useState(0);

  useEffect(() => {
    let alive = true;
    fetch("/api/pack-check", { cache: "no-store" })
      .then((response) => {
        if (!response.ok) throw new Error(`The check answered ${response.status}`);
        return response.json() as Promise<Answer>;
      })
      .then((body) => {
        if (alive) setAnswer(body);
      })
      .catch((problem: unknown) => {
        if (alive) setError(problem instanceof Error ? problem.message : "The check could not run");
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [refreshKey]);

  const rows = answer?.rows ?? [];
  const failing = rows.filter((row) => !row.ok).length;

  return (
    <AdminShell
      active="designs"
      title="Pack check"
      description="Read-only: the GLB, print-area SVG and design of every product pack, measured."
    >
      <AdminCard data-pack-check="true">
        <AdminCardHeader
          title="Packs"
          description="Aspect ratios are width ÷ height. The 2 % tolerance is the line a pack must stay inside before the cards use it."
          actions={
            <AdminButton
              variant="ghost"
              onClick={() => {
                setLoading(true);
                setError(null);
                setRefreshKey((key) => key + 1);
              }}
              disabled={loading}
            >
              <RefreshCw size={13} className={loading ? "animate-spin" : ""} /> Check again
            </AdminButton>
          }
        />
        {answer ? (
          <p className="mb-3 flex flex-wrap items-center gap-2 text-[10px] text-[#5c6673]" data-pack-check-source={answer.source}>
            <span>List from {answer.source === "listing" ? "the bucket (mhfashionwk)" : "the built-in packs"}</span>
            {failing ? (
              <span className="inline-flex items-center gap-1 text-[#c9424a]"><AlertTriangle size={12} /> {failing} pack{failing === 1 ? "" : "s"} need attention</span>
            ) : (
              <span className="inline-flex items-center gap-1 text-[#2f8f3c]"><CheckCircle2 size={12} /> every measured pack is inside tolerance</span>
            )}
            {answer.listingError ? <span className="text-[#9a6c07]">{answer.listingError}</span> : null}
          </p>
        ) : null}
        {error ? <p className="rounded-xl bg-[#ffeaeb] px-3 py-2 text-[11px] text-[#c9424a]" data-pack-check-error>{error}</p> : null}
        {loading && !answer ? <p className="text-[11px] text-[#8c95a1]">Measuring the packs…</p> : null}

        {rows.length ? (
          <>
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full min-w-[720px] border-collapse text-left text-[11px]">
                <thead>
                  <tr className="border-b border-[#e8ebef] text-[9px] uppercase tracking-wide text-[#8c95a1]">
                    <th className="py-2 pr-3">Pack</th>
                    <th className="py-2 pr-3">Status</th>
                    <th className="py-2 pr-3">Numbers</th>
                    <th className="py-2">Findings</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row) => (
                    <tr key={`${row.pack.family}/${row.pack.series}/${row.pack.model}`} data-pack-check-row className="border-b border-[#f0f2f5] align-top">
                      <td className="py-2 pr-3">
                        <p className="font-semibold text-[#162233]">{row.pack.product}</p>
                        <p className="text-[10px] text-[#8c95a1]">{row.pack.family} · {row.pack.series} · {row.pack.model}</p>
                        <p className="text-[10px] text-[#8c95a1]">{row.pack.file}.glb</p>
                      </td>
                      <td className="py-2 pr-3"><Status row={row} /></td>
                      <td className="py-2 pr-3"><Facts row={row} /></td>
                      <td className="py-2"><Issues row={row} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="space-y-2 md:hidden">
              {rows.map((row) => (
                <article key={`${row.pack.family}/${row.pack.series}/${row.pack.model}`} data-pack-check-row className="rounded-xl border border-[#e8ebef] p-3">
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <div>
                      <p className="text-[11px] font-semibold text-[#162233]">{row.pack.product}</p>
                      <p className="text-[10px] text-[#8c95a1]">{row.pack.family} · {row.pack.model}</p>
                    </div>
                    <Status row={row} />
                  </div>
                  <Facts row={row} />
                  <div className="mt-2"><Issues row={row} /></div>
                </article>
              ))}
            </div>
          </>
        ) : null}
      </AdminCard>
    </AdminShell>
  );
}
