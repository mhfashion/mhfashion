"use client";

import { ImagePlus, Upload } from "lucide-react";
import { useState } from "react";
import AdminShell from "@/components/admin/AdminShell";
import { AdminBadge, AdminButton, AdminCard, AdminCardHeader, AdminInput } from "@/components/admin/AdminUi";

const THUMB_EDGE = 512;

function slugify(value: string): string {
  return value.replace(/\.png$/i, "").trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 64);
}

async function makeThumbnail(file: File): Promise<Blob> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, THUMB_EDGE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Your browser could not create the photo preview.");
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/webp", 0.82));
  if (!blob) throw new Error("Your browser could not encode the WebP preview.");
  return blob;
}

export default function AdminPhotos() {
  const [file, setFile] = useState<File | null>(null);
  const [name, setName] = useState("");
  const [uploading, setUploading] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  async function upload() {
    if (!file) return;
    setUploading(true);
    setMessage("");
    setError("");
    try {
      const thumbnail = await makeThumbnail(file);
      const form = new FormData();
      form.set("file", file);
      form.set("thumbnail", new File([thumbnail], "thumb.webp", { type: "image/webp" }));
      form.set("slug", slugify(file.name));
      form.set("name", name.trim() || file.name.replace(/\.png$/i, ""));
      const response = await fetch("/api/admin/photos", { method: "POST", body: form });
      const payload = (await response.json()) as { name?: string; reason?: string; error?: string };
      if (!response.ok) throw new Error(payload.reason ?? payload.error ?? "The photo could not be uploaded.");
      setMessage(`${payload.name ?? "Photo"} uploaded. Its photo.png, thumb.webp, meta.json and licence record are ready in R2.`);
      setFile(null);
      setName("");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "The photo could not be uploaded.");
    } finally {
      setUploading(false);
    }
  }

  return (
    <AdminShell active="photos" title="Photos" description="Upload one PNG; the R2 photo folder and Canva-style preview are created automatically.">
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_360px]">
        <AdminCard>
          <AdminCardHeader title="Editor photo library" description="Admin PNG uploads become photo.png + thumb.webp + meta.json in R2." />
          <div className="space-y-4 p-4 sm:p-5">
            <label className="block text-[10px] font-bold text-[#596574]">
              Photo PNG
              <span className="mt-1.5 flex min-h-32 cursor-pointer flex-col items-center justify-center rounded-2xl border border-dashed border-[#b9d99c] bg-[#f7fbf3] px-4 text-center text-[11px] font-semibold text-[#3f8c22] hover:bg-[#eef8e6]">
                <ImagePlus size={24} className="mb-2" />
                {file ? file.name : "Choose a PNG photo"}
                <span className="mt-1 text-[9px] font-normal text-[#87909b]">The server keeps the original PNG and the browser creates a 512px WebP card preview.</span>
                <input type="file" accept="image/png,.png" className="sr-only" onChange={(event) => setFile(event.target.files?.[0] ?? null)} />
              </span>
            </label>
            <label className="block text-[10px] font-bold text-[#596574]">
              Photo name (optional)
              <AdminInput value={name} onChange={(event) => setName(event.target.value)} placeholder="Defaults to the PNG filename" className="mt-1.5" />
            </label>
            {error ? <p role="alert" className="rounded-xl bg-[#fff0f1] px-3 py-2 text-[10px] font-semibold text-[#c9424a]">{error}</p> : null}
            {message ? <p role="status" className="rounded-xl bg-[#e7f8e2] px-3 py-2 text-[10px] font-semibold text-[#2f8f3c]">{message}</p> : null}
            <AdminButton disabled={!file || uploading} onClick={() => void upload()}><Upload size={14} />{uploading ? "Preparing preview…" : "Upload to R2"}</AdminButton>
          </div>
        </AdminCard>
        <AdminCard>
          <AdminCardHeader title="What happens automatically" />
          <div className="space-y-3 p-4 text-[10px] leading-relaxed text-[#66717e] sm:p-5">
            <div className="flex items-center justify-between gap-3"><span>Original</span><AdminBadge tone="blue">photo.png</AdminBadge></div>
            <div className="flex items-center justify-between gap-3"><span>Sidebar preview</span><AdminBadge tone="green">thumb.webp</AdminBadge></div>
            <div className="flex items-center justify-between gap-3"><span>Metadata</span><AdminBadge tone="violet">meta.json</AdminBadge></div>
            <div className="flex items-center justify-between gap-3"><span>Catalogue</span><AdminBadge tone="amber">rebuilt</AdminBadge></div>
            <p className="border-t border-[#edf0f3] pt-3">The upload is authenticated server-side. The R2 key is generated from the filename; the admin does not need to create folders or write JSON files.</p>
          </div>
        </AdminCard>
      </div>
    </AdminShell>
  );
}
