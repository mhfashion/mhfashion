"use client";

import { useMemo, useState } from "react";
import { EyeOff, RotateCcw, Search, ShieldAlert } from "lucide-react";
import AdminShell from "@/components/admin/AdminShell";
import {
  AdminBadge, AdminButton, AdminCard, AdminCardHeader, AdminDrawer, AdminEmpty, AdminField, AdminInput,
  AdminSelect, AdminStat, AdminTextarea,
} from "@/components/admin/AdminUi";
import { updateAdminData, useAdminDemoData } from "@/lib/admin-demo-store";
import { formatAdminDate, recordDesignTakedown, setDesignStatus, type AdminDesignStatus } from "@/lib/admin-demo-data";

const STATUS_TONES: Record<AdminDesignStatus, "green" | "amber" | "slate"> = {
  Published: "green", Draft: "amber", Hidden: "slate",
};

/**
 * Designs are the shop's own artwork library: what the editor has saved, who made it, and what has been
 * taken down. A takedown hides the design and keeps the claim; it never touches an order, because a paid
 * order is still produced and delivered (Plan §8.1).
 */
export default function AdminDesigns() {
  const data = useAdminDemoData();
  const [term, setTerm] = useState("");
  const [status, setStatus] = useState<"All" | AdminDesignStatus>("All");
  const [claim, setClaim] = useState<{ designId: string; designName: string } | null>(null);
  const [claimant, setClaimant] = useState("");
  const [note, setNote] = useState("");
  const [issue, setIssue] = useState("");

  const designs = useMemo(() => {
    const needle = term.trim().toLowerCase();
    return data.designs
      .filter((design) => status === "All" || design.status === status)
      .filter((design) => !needle || `${design.name} ${design.author} ${design.product}`.toLowerCase().includes(needle))
      .slice()
      .sort((left, right) => right.createdAt.localeCompare(left.createdAt));
  }, [data.designs, term, status]);

  const live = data.designs.filter((design) => design.status === "Published").length;
  const hidden = data.designs.filter((design) => design.status === "Hidden").length;

  function openClaim(designId: string, designName: string) {
    setClaim({ designId, designName });
    setClaimant("");
    setNote("");
    setIssue("");
  }

  function takeDown() {
    if (!claim) return;
    if (!claimant.trim()) {
      setIssue("Name the claimant: a takedown without a record cannot be answered.");
      return;
    }
    if (!note.trim()) {
      setIssue("Write what was claimed, so the shop can answer it later.");
      return;
    }
    const at = new Date().toISOString();
    updateAdminData((current) => recordDesignTakedown(current, {
      designId: claim.designId, claimant, note, admin: "Admin", at,
    }));
    setClaim(null);
  }

  return (
    <AdminShell
      active="designs"
      title="Designs"
      description="The shop's artwork: what is live, what is hidden, and every claim that took one down."
    >
      <div className="grid gap-3 sm:grid-cols-3">
        <AdminStat label="Designs" value={String(data.designs.length)} hint="In the library" />
        <AdminStat label="Published" value={String(live)} hint="Shown to shoppers" />
        <AdminStat label="Hidden" value={String(hidden)} hint="Taken down or retired" />
      </div>

      <AdminCard>
        <AdminCardHeader
          title="Design library"
          description="A takedown hides the design and keeps the claim. Orders already placed are never changed."
        />
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <label className="flex h-9 min-w-[200px] flex-1 items-center gap-2 rounded-full border border-[#e6e9ed] bg-[#f8f9fb] px-3 text-[#8c95a1] focus-within:border-[#a5d972] focus-within:bg-white">
            <Search size={14} className="shrink-0" />
            <input
              value={term}
              onChange={(event) => setTerm(event.target.value)}
              aria-label="Search designs"
              placeholder="Search a design, an author or a product..."
              className="min-w-0 flex-1 bg-transparent text-[11px] text-[#252c37] outline-none placeholder:text-[#9da5af]"
            />
          </label>
          <AdminSelect
            value={status}
            onChange={(event) => setStatus(event.target.value as "All" | AdminDesignStatus)}
            aria-label="Filter by status"
            data-design-status-filter
            className="!w-[140px]"
          >
            <option value="All">All designs</option>
            <option value="Published">Published</option>
            <option value="Draft">Draft</option>
            <option value="Hidden">Hidden</option>
          </AdminSelect>
        </div>
        {designs.length === 0 ? (
          <AdminEmpty title="No design matches" description="Try another word, or clear the status filter." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] text-left text-[11px]">
              <thead className="text-[9px] uppercase tracking-wide text-[#7b8794]">
                <tr>
                  <th className="py-2 pr-3">Design</th>
                  <th className="py-2 pr-3">Author</th>
                  <th className="py-2 pr-3">Product</th>
                  <th className="py-2 pr-3">Added</th>
                  <th className="py-2 pr-3">Prints</th>
                  <th className="py-2 pr-3">Status</th>
                  <th className="py-2 pr-3">Claims</th>
                  <th className="py-2" />
                </tr>
              </thead>
              <tbody>
                {designs.map((design) => {
                  const claims = data.designTakedowns.filter((entry) => entry.designId === design.id).length;
                  return (
                    <tr key={design.id} data-design-row={design.id} className="border-t border-[#edf0f3]">
                      <td className="py-2 pr-3 font-bold text-[#202733]">{design.name}</td>
                      <td className="py-2 pr-3 text-[#5c6873]">{design.author}</td>
                      <td className="py-2 pr-3 text-[#5c6873]">{design.product}</td>
                      <td className="py-2 pr-3 text-[#7b8794]">{formatAdminDate(design.createdAt)}</td>
                      <td className="py-2 pr-3 tabular-nums text-[#5c6873]">{design.downloads}</td>
                      <td className="py-2 pr-3"><AdminBadge tone={STATUS_TONES[design.status]}>{design.status}</AdminBadge></td>
                      <td className="py-2 pr-3">
                        {claims ? <AdminBadge tone="amber">{claims} claim{claims === 1 ? "" : "s"}</AdminBadge> : <span className="text-[#a0a8b2]">—</span>}
                      </td>
                      <td className="py-2">
                        <div className="flex flex-wrap justify-end gap-1.5">
                          {design.status !== "Hidden" ? (
                            <AdminButton
                              compact
                              variant="secondary"
                              data-design-hide={design.id}
                              onClick={() => updateAdminData((current) => setDesignStatus(current, design.id, "Hidden"))}
                            >
                              <EyeOff size={12} /> Hide
                            </AdminButton>
                          ) : (
                            <AdminButton
                              compact
                              variant="secondary"
                              data-design-restore={design.id}
                              onClick={() => updateAdminData((current) => setDesignStatus(current, design.id, "Published"))}
                            >
                              <RotateCcw size={12} /> Restore
                            </AdminButton>
                          )}
                          <AdminButton compact variant="danger" data-design-claim={design.id} onClick={() => openClaim(design.id, design.name)}>
                            <ShieldAlert size={12} /> Take down
                          </AdminButton>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </AdminCard>

      <AdminCard>
        <AdminCardHeader
          title="Takedown record"
          description="Plan §8.1: the shop sells the design, it does not own it. Every claim keeps the claimant, the note and who filed it."
        />
        {data.designTakedowns.length === 0 ? (
          <AdminEmpty title="No takedown yet" description="A claim recorded here hides the design and leaves every order untouched." />
        ) : (
          <ul className="divide-y divide-[#eef0f3]" data-design-claims>
            {data.designTakedowns.map((entry) => (
              <li key={entry.id} className="flex flex-wrap items-baseline justify-between gap-2 py-2 text-[11px]">
                <span className="min-w-0">
                  <span className="block font-bold text-[#202733]">{entry.designName}</span>
                  <span className="block text-[10px] text-[#5c6873]">{entry.note}</span>
                </span>
                <span className="text-right text-[9px] text-[#7b8794]">
                  {entry.claimant} · {entry.admin} · {formatAdminDate(entry.at)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </AdminCard>

      <AdminDrawer
        open={Boolean(claim)}
        title={claim ? `Take down ${claim.designName}` : "Take down a design"}
        description="The design is hidden and the claim is recorded. Orders that already carry it are produced as paid."
        onClose={() => setClaim(null)}
        footer={(
          <div className="flex justify-end gap-2">
            <AdminButton variant="secondary" onClick={() => setClaim(null)}>Cancel</AdminButton>
            <AdminButton variant="danger" data-design-claim-confirm onClick={takeDown}>Take down</AdminButton>
          </div>
        )}
      >
        <div className="space-y-3">
          <AdminField label="Claimant" hint="The person or company making the claim.">
            <AdminInput value={claimant} onChange={(event) => setClaimant(event.target.value)} data-design-claimant aria-label="Claimant" />
          </AdminField>
          <AdminField label="What was claimed" hint="The reference the shop can answer later (a ticket, a message, a rights notice).">
            <AdminTextarea value={note} onChange={(event) => setNote(event.target.value)} data-design-claim-note aria-label="Claim note" rows={4} />
          </AdminField>
          {issue ? <p role="alert" data-design-claim-issue className="rounded-lg bg-[#fdf1f1] px-3 py-2 text-[10px] font-semibold text-[#a63b3b]">{issue}</p> : null}
        </div>
      </AdminDrawer>
    </AdminShell>
  );
}
