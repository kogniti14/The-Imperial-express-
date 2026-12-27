'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Upload, X, ShieldCheck, AlertCircle, ZoomIn, ZoomOut, Move, RotateCw } from 'lucide-react';
import { MAX_SCHOOL_LOGO_BYTES, SCHOOL_LOGO_MANDATORY_MESSAGE } from '@/lib/school-validation';

/**
 * Interactive Official School Logo Uploader with:
 *  - Accepts PNG, JPG, JPEG, and WEBP (max 3 MB)
 *  - Prefers transparent PNG (preserves alpha channel!)
 *  - Instant preview with Crop, Zoom, Drag-to-Reposition & Rotate
 *  - Exports crisp 400×400 transparent PNG data URI (100% embeddable by pdf-lib!)
 *  - Replace & Remove controls
 */
export function SchoolLogoUploader({
  value,
  onChange,
  required = false,
  label = 'Official School Logo',
  helper = SCHOOL_LOGO_MANDATORY_MESSAGE,
}: {
  value: string;
  onChange: (dataUri: string) => void;
  required?: boolean;
  label?: string;
  helper?: string;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [rawSrc, setRawSrc] = useState<string | null>(null);
  const [imgEl, setImgEl] = useState<HTMLImageElement | null>(null);
  const [zoom, setZoom] = useState(1);
  const [rotation, setRotation] = useState(0);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [dragging, setDragging] = useState(false);
  const dragStartRef = useRef({ x: 0, y: 0, ox: 0, oy: 0 });
  const [error, setError] = useState<string | null>(null);
  const [processing, setProcessing] = useState(false);

  const exportCroppedPng = useCallback(
    (image: HTMLImageElement, z: number, rot: number, off: { x: number; y: number }) => {
      const size = 400;
      const canvas = document.createElement('canvas');
      canvas.width = size;
      canvas.height = size;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      // Clear with full transparency (preserves transparent PNG crests!)
      ctx.clearRect(0, 0, size, size);

      const baseScale = Math.min(size / image.width, size / image.height) * 0.92;
      const drawW = image.width * baseScale * z;
      const drawH = image.height * baseScale * z;

      ctx.save();
      ctx.translate(size / 2 + off.x, size / 2 + off.y);
      ctx.rotate((rot * Math.PI) / 180);
      ctx.drawImage(image, -drawW / 2, -drawH / 2, drawW, drawH);
      ctx.restore();

      const pngUri = canvas.toDataURL('image/png');
      onChange(pngUri);
    },
    [onChange]
  );

  useEffect(() => {
    if (!imgEl) return;
    const t = setTimeout(() => exportCroppedPng(imgEl, zoom, rotation, offset), 40);
    return () => clearTimeout(t);
  }, [imgEl, zoom, rotation, offset, exportCroppedPng]);

  async function handleFile(file: File | null) {
    if (!file) return;
    setError(null);
    if (!['image/png', 'image/jpeg', 'image/jpg', 'image/webp'].includes(file.type)) {
      setError('Upload a valid PNG, JPG, JPEG, or WEBP logo image (SVG is not allowed).');
      return;
    }
    if (file.size > MAX_SCHOOL_LOGO_BYTES) {
      setError('School logo exceeds maximum file size of 3 MB.');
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

      setRawSrc(rawUrl);
      setImgEl(img);
      setZoom(1);
      setRotation(0);
      setOffset({ x: 0, y: 0 });
      exportCroppedPng(img, 1, 0, { x: 0, y: 0 });
    } catch {
      setError('Could not process that image file. Try a valid PNG, JPG, or WEBP logo.');
    } finally {
      setProcessing(false);
      if (inputRef.current) inputRef.current.value = '';
    }
  }

  function startDrag(e: React.PointerEvent<HTMLDivElement>) {
    if (!imgEl) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    setDragging(true);
    dragStartRef.current = { x: e.clientX, y: e.clientY, ox: offset.x, oy: offset.y };
  }

  function onDragMove(e: React.PointerEvent<HTMLDivElement>) {
    if (!dragging) return;
    const dx = (e.clientX - dragStartRef.current.x) * 2;
    const dy = (e.clientY - dragStartRef.current.y) * 2;
    setOffset({
      x: Math.max(-180, Math.min(180, dragStartRef.current.ox + dx)),
      y: Math.max(-180, Math.min(180, dragStartRef.current.oy + dy)),
    });
  }

  function endDrag() {
    setDragging(false);
  }

  function clearLogo() {
    setRawSrc(null);
    setImgEl(null);
    setZoom(1);
    setRotation(0);
    setOffset({ x: 0, y: 0 });
    setError(null);
    onChange('');
  }

  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label className="label mb-0">
          {label} {required && <span className="text-rose-600">* (Mandatory)</span>}
        </label>
        <span className="text-[10px] font-semibold text-gold-700 inline-flex items-center gap-1">
          <ShieldCheck className="h-3 w-3" /> Transparent PNG Preferred · Max 3 MB
        </span>
      </div>

      <div
        className={`rounded-xl border p-4 space-y-3 ${
          required && !value ? 'border-amber-300 bg-amber-50/40' : 'border-ivory-300 bg-ivory-50/70'
        }`}
      >
        <div className="flex flex-wrap items-start gap-4">
          {/* Interactive Crop / Reposition Preview Box */}
          <div className="space-y-1.5 shrink-0">
            <div
              onPointerDown={startDrag}
              onPointerMove={onDragMove}
              onPointerUp={endDrag}
              onPointerCancel={endDrag}
              className={`h-28 w-28 rounded-xl border-2 border-gold-300 flex items-center justify-center overflow-hidden select-none touch-none ${
                imgEl ? 'cursor-grab active:cursor-grabbing' : ''
              }`}
              style={{
                backgroundImage:
                  'linear-gradient(45deg, #f1f0ec 25%, transparent 25%), linear-gradient(-45deg, #f1f0ec 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #f1f0ec 75%), linear-gradient(-45deg, transparent 75%, #f1f0ec 75%)',
                backgroundSize: '14px 14px',
                backgroundPosition: '0 0, 0 7px, 7px -7px, -7px 0px',
                backgroundColor: '#ffffff',
              }}
              title={imgEl ? 'Drag to reposition logo inside frame' : 'School logo preview'}
            >
              {value ? (
                <img src={value} alt="School logo preview" draggable={false} className="h-full w-full object-contain pointer-events-none" />
              ) : (
                <div className="flex flex-col items-center gap-1 text-imperial-400 text-[10px] text-center px-2">
                  <Upload className="h-5 w-5" />
                  <span>{required ? 'Required' : 'No Logo'}</span>
                </div>
              )}
            </div>
            {imgEl && (
              <div className="text-[9px] text-imperial-500 flex items-center justify-center gap-1">
                <Move className="h-2.5 w-2.5" /> Drag to reposition
              </div>
            )}
          </div>

          <div className="flex-1 min-w-[220px] space-y-2.5">
            <p className="text-[11px] text-imperial-700 leading-relaxed">{helper}</p>

            <div className="flex flex-wrap gap-2">
              <input
                ref={inputRef}
                type="file"
                accept=".png,.jpg,.jpeg,.webp,image/png,image/jpeg,image/webp"
                className="hidden"
                onChange={(e) => handleFile(e.target.files?.[0] || null)}
              />
              <button
                type="button"
                disabled={processing}
                onClick={() => inputRef.current?.click()}
                className="btn-outline py-1.5 px-3 text-xs"
              >
                <Upload className="h-3.5 w-3.5" /> {processing ? 'Processing…' : value ? 'Replace Logo' : 'Upload Official Logo'}
              </button>
              {value && (
                <button
                  type="button"
                  onClick={clearLogo}
                  className="inline-flex items-center gap-1 rounded-lg border border-rose-200 px-2.5 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-50"
                >
                  <X className="h-3.5 w-3.5" /> Remove
                </button>
              )}
            </div>

            {/* Crop / Zoom / Rotate Controls once an image is selected */}
            {rawSrc && imgEl && (
              <div className="flex flex-wrap items-center gap-2 pt-1 text-[10px]">
                <button
                  type="button"
                  onClick={() => setZoom((z) => Math.max(0.5, +(z - 0.1).toFixed(2)))}
                  className="rounded border border-ivory-300 bg-white px-2 py-1 inline-flex items-center gap-1 hover:border-gold-400"
                >
                  <ZoomOut className="h-3 w-3" /> Zoom Out
                </button>
                <span className="font-mono font-bold text-imperial-700">{Math.round(zoom * 100)}%</span>
                <button
                  type="button"
                  onClick={() => setZoom((z) => Math.min(2.5, +(z + 0.1).toFixed(2)))}
                  className="rounded border border-ivory-300 bg-white px-2 py-1 inline-flex items-center gap-1 hover:border-gold-400"
                >
                  <ZoomIn className="h-3 w-3" /> Zoom In
                </button>
                <button
                  type="button"
                  onClick={() => setRotation((r) => (r + 90) % 360)}
                  className="rounded border border-ivory-300 bg-white px-2 py-1 inline-flex items-center gap-1 hover:border-gold-400"
                >
                  <RotateCw className="h-3 w-3" /> Rotate
                </button>
                <button
                  type="button"
                  onClick={() => { setZoom(1); setRotation(0); setOffset({ x: 0, y: 0 }); }}
                  className="text-gold-700 font-semibold hover:underline ml-1"
                >
                  Reset
                </button>
              </div>
            )}

            {error && (
              <div className="text-[11px] text-rose-700 font-semibold flex items-center gap-1">
                <AlertCircle className="h-3.5 w-3.5 shrink-0" /> {error}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
