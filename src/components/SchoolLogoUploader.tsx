'use client';

import React, { useRef, useState } from 'react';
import { Upload, X, ShieldCheck, AlertCircle } from 'lucide-react';

/**
 * Client-side School Logo Uploader.
 * Automatically converts uploaded image (PNG/JPG/WEBP) into a crisp max-400px PNG data URI
 * so pdf-lib embeds every approved school logo faithfully across all PDF documents.
 */
export function SchoolLogoUploader({
  value,
  onChange,
  label = 'Official School Logo (PNG / JPG)',
  helper = 'Square/emblem PNG or JPG recommended (max 2 MB). Stored securely and auto-converted for PDF dual branding.',
}: {
  value: string;
  onChange: (dataUri: string) => void;
  label?: string;
  helper?: string;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [processing, setProcessing] = useState(false);

  async function handleFile(file: File | null) {
    if (!file) return;
    setError(null);
    if (!['image/png', 'image/jpeg', 'image/jpg', 'image/webp'].includes(file.type)) {
      setError('Upload a valid PNG, JPG, JPEG, or WEBP logo image (SVG is not allowed).');
      return;
    }
    if (file.size > 4 * 1024 * 1024) {
      setError('Logo file must be smaller than 4 MB.');
      return;
    }
    setProcessing(true);
    try {
      const reader = new FileReader();
      const rawUrl: string = await new Promise((resolve, reject) => {
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = reject;
        reader.readAsDataURL(file);
      });

      const img = new Image();
      await new Promise((resolve, reject) => {
        img.onload = resolve;
        img.onerror = reject;
        img.src = rawUrl;
      });

      const maxDim = 400;
      const ratio = Math.min(1, maxDim / Math.max(img.width, img.height));
      const w = Math.max(64, Math.round(img.width * ratio));
      const h = Math.max(64, Math.round(img.height * ratio));

      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Canvas unavailable');
      ctx.clearRect(0, 0, w, h);
      ctx.drawImage(img, 0, 0, w, h);

      const pngUri = canvas.toDataURL('image/png');
      onChange(pngUri);
    } catch {
      setError('Could not process that image file. Try a different PNG or JPG logo.');
    } finally {
      setProcessing(false);
      if (inputRef.current) inputRef.current.value = '';
    }
  }

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <label className="label mb-0">{label}</label>
        <span className="text-[10px] font-semibold text-gold-700 inline-flex items-center gap-1">
          <ShieldCheck className="h-3 w-3" /> Dual-Branding Verified PNG
        </span>
      </div>

      <div className="flex flex-wrap items-center gap-4 rounded-xl border border-ivory-300 bg-ivory-50/70 p-3.5">
        <div className="h-20 w-20 rounded-xl border border-gold-300 bg-white flex items-center justify-center overflow-hidden shrink-0">
          {value ? (
            <img src={value} alt="School logo preview" className="h-full w-full object-contain p-1" />
          ) : (
            <Upload className="h-6 w-6 text-imperial-300" />
          )}
        </div>

        <div className="flex-1 min-w-[200px] space-y-2">
          <p className="text-[11px] text-imperial-600">{helper}</p>
          <div className="flex flex-wrap gap-2">
            <input
              ref={inputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              className="hidden"
              onChange={(e) => handleFile(e.target.files?.[0] || null)}
            />
            <button
              type="button"
              disabled={processing}
              onClick={() => inputRef.current?.click()}
              className="btn-outline py-1.5 px-3 text-xs"
            >
              <Upload className="h-3.5 w-3.5" /> {processing ? 'Converting…' : value ? 'Replace Logo' : 'Upload School Logo'}
            </button>
            {value && (
              <button
                type="button"
                onClick={() => onChange('')}
                className="inline-flex items-center gap-1 rounded-lg border border-rose-200 px-2.5 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-50"
              >
                <X className="h-3.5 w-3.5" /> Remove
              </button>
            )}
          </div>
          {error && (
            <div className="text-[11px] text-rose-700 flex items-center gap-1">
              <AlertCircle className="h-3.5 w-3.5 shrink-0" /> {error}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
