'use client';

import React, { useEffect, useRef, useState, useCallback } from 'react';
import { Upload, RotateCw, Trash2, RefreshCw, ZoomIn, AlertCircle, CheckCircle2, Camera } from 'lucide-react';

const ALLOWED_TYPES = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp'];
const MAX_RAW_BYTES = 2 * 1024 * 1024; // 2 MB
const OUT_W = 350; // Passport aspect ratio 3.5 : 4.5 (crisp for admit cards & certificates!)
const OUT_H = 450;

export function PassportPhotoUploader({
  value,
  onChange,
  required = true,
  label = 'Student Passport Size Photograph',
  helperText = 'Recent front-facing passport-size photo on light background (JPG, JPEG, PNG, WEBP · max 2 MB).',
}: {
  value: string;
  onChange: (dataUri: string) => void;
  required?: boolean;
  label?: string;
  helperText?: string;
}) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [sourceImg, setSourceImg] = useState<HTMLImageElement | null>(null);
  const [zoom, setZoom] = useState(1);
  const [rotation, setRotation] = useState(0); // 0, 90, 180, 270
  const [offsetX, setOffsetX] = useState(0);
  const [offsetY, setOffsetY] = useState(0);
  const [dragging, setDragging] = useState(false);
  const dragStartRef = useRef<{ x: number; y: number; ox: number; oy: number } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [fileInfo, setFileInfo] = useState<string | null>(null);

  const renderCrop = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas || !sourceImg) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    canvas.width = OUT_W;
    canvas.height = OUT_H;

    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, OUT_W, OUT_H);

    const rotRad = (rotation * Math.PI) / 180;
    const isRotated90 = rotation % 180 !== 0;
    const iw = isRotated90 ? sourceImg.height : sourceImg.width;
    const ih = isRotated90 ? sourceImg.width : sourceImg.height;

    // Cover fit so there are zero empty borders by default
    const baseScale = Math.max(OUT_W / iw, OUT_H / ih);
    const scale = baseScale * zoom;

    ctx.save();
    ctx.translate(OUT_W / 2 + offsetX, OUT_H / 2 + offsetY);
    ctx.rotate(rotRad);
    ctx.scale(scale, scale);
    ctx.drawImage(sourceImg, -sourceImg.width / 2, -sourceImg.height / 2);
    ctx.restore();

    const dataUri = canvas.toDataURL('image/jpeg', 0.88);
    onChange(dataUri);
  }, [sourceImg, zoom, rotation, offsetX, offsetY, onChange]);

  useEffect(() => {
    if (sourceImg) {
      renderCrop();
    }
  }, [sourceImg, zoom, rotation, offsetX, offsetY, renderCrop]);

  function handleFile(file: File | null | undefined) {
    setErr(null);
    if (!file) return;
    if (!ALLOWED_TYPES.includes(file.type.toLowerCase())) {
      setErr('Only JPG, JPEG, PNG, and WEBP images are supported.');
      return;
    }
    if (file.size > MAX_RAW_BYTES) {
      setErr('File is too large. Maximum allowed photograph size is 2 MB.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        setZoom(1);
        setRotation(0);
        setOffsetX(0);
        setOffsetY(0);
        setSourceImg(img);
        setFileInfo(`${file.name} (${Math.round(file.size / 1024)} KB)`);
      };
      img.onerror = () => {
        setErr('Unable to read image content. Please select a valid photograph file.');
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  }

  function handleRemove() {
    setSourceImg(null);
    setFileInfo(null);
    setErr(null);
    setZoom(1);
    setRotation(0);
    setOffsetX(0);
    setOffsetY(0);
    onChange('');
    if (inputRef.current) inputRef.current.value = '';
  }

  return (
    <div className="rounded-2xl border border-gold-300 bg-gold-50/40 p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label className="text-xs font-bold uppercase tracking-wider text-imperial-900 flex items-center gap-1.5">
          <Camera className="h-4 w-4 text-gold-700" />
          {label} {required && <span className="text-rose-600">*</span>}
        </label>
        {value ? (
          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 border border-emerald-300 px-2.5 py-0.5 text-[10px] font-bold text-emerald-800">
            <CheckCircle2 className="h-3 w-3" /> Ready (350×450 Passport)
          </span>
        ) : (
          <span className="inline-flex items-center gap-1 rounded-full bg-rose-50 border border-rose-200 px-2.5 py-0.5 text-[10px] font-bold text-rose-700">
            {required ? 'Required' : 'Optional'}
          </span>
        )}
      </div>

      <input
        ref={inputRef}
        type="file"
        accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
        className="hidden"
        onChange={(e) => handleFile(e.target.files?.[0])}
      />

      {err && (
        <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800 flex items-center gap-2">
          <AlertCircle className="h-4 w-4 shrink-0" /> {err}
        </div>
      )}

      {!sourceImg && !value ? (
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          className="w-full rounded-xl border-2 border-dashed border-gold-400 bg-white hover:bg-ivory-50 transition p-6 text-center space-y-2"
        >
          <Upload className="h-8 w-8 text-gold-700 mx-auto" />
          <div className="text-sm font-bold text-imperial-950">Click to Upload Passport Size Photograph</div>
          <p className="text-[11px] text-imperial-500 max-w-md mx-auto">{helperText}</p>
        </button>
      ) : (
        <div className="flex flex-col sm:flex-row gap-4 items-center sm:items-start">
          {/* Live Interactive Passport Crop Preview */}
          <div className="shrink-0 space-y-1.5 text-center">
            {sourceImg ? (
              <div
                onPointerDown={(e) => {
                  setDragging(true);
                  dragStartRef.current = { x: e.clientX, y: e.clientY, ox: offsetX, oy: offsetY };
                }}
                onPointerMove={(e) => {
                  if (!dragging || !dragStartRef.current) return;
                  setOffsetX(dragStartRef.current.ox + (e.clientX - dragStartRef.current.x));
                  setOffsetY(dragStartRef.current.oy + (e.clientY - dragStartRef.current.y));
                }}
                onPointerUp={() => {
                  setDragging(false);
                  dragStartRef.current = null;
                }}
                onPointerLeave={() => {
                  setDragging(false);
                  dragStartRef.current = null;
                }}
                className="w-[140px] h-[180px] rounded-xl overflow-hidden border-2 border-imperial-900 shadow-md cursor-move touch-none bg-white mx-auto"
                title="Drag to reposition photograph"
              >
                <canvas ref={canvasRef} className="w-full h-full block" />
              </div>
            ) : (
              <div className="w-[140px] h-[180px] rounded-xl overflow-hidden border-2 border-imperial-900 shadow-md bg-white mx-auto">
                <img src={value} alt="Passport preview" className="w-full h-full object-cover object-top" />
              </div>
            )}
            <div className="text-[10px] text-imperial-500">{sourceImg ? 'Drag inside frame to adjust' : 'Saved Photograph'}</div>
          </div>

          {/* Crop, Rotate, Zoom & Actions */}
          <div className="flex-1 w-full space-y-3 text-xs">
            {sourceImg && (
              <>
                <div>
                  <div className="flex items-center justify-between text-[11px] font-semibold text-imperial-700 mb-1">
                    <span className="inline-flex items-center gap-1"><ZoomIn className="h-3.5 w-3.5" /> Zoom</span>
                    <span>{Math.round(zoom * 100)}%</span>
                  </div>
                  <input
                    type="range"
                    min="1"
                    max="3"
                    step="0.05"
                    value={zoom}
                    onChange={(e) => setZoom(Number(e.target.value))}
                    className="w-full accent-imperial-900"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="text-[10px] font-semibold text-imperial-600">Horizontal</label>
                    <input type="range" min="-120" max="120" value={offsetX} onChange={(e) => setOffsetX(Number(e.target.value))} className="w-full accent-imperial-900" />
                  </div>
                  <div>
                    <label className="text-[10px] font-semibold text-imperial-600">Vertical</label>
                    <input type="range" min="-120" max="120" value={offsetY} onChange={(e) => setOffsetY(Number(e.target.value))} className="w-full accent-imperial-900" />
                  </div>
                </div>
              </>
            )}

            {fileInfo && <div className="text-[11px] text-imperial-500 truncate">{fileInfo}</div>}

            <div className="flex flex-wrap gap-2 pt-1">
              {sourceImg && (
                <button
                  type="button"
                  onClick={() => setRotation((r) => (r + 90) % 360)}
                  className="btn-outline py-1.5 px-3 text-xs inline-flex items-center gap-1"
                >
                  <RotateCw className="h-3.5 w-3.5" /> Rotate 90°
                </button>
              )}
              <button
                type="button"
                onClick={() => inputRef.current?.click()}
                className="btn-outline py-1.5 px-3 text-xs inline-flex items-center gap-1"
              >
                <RefreshCw className="h-3.5 w-3.5" /> Replace Photo
              </button>
              <button
                type="button"
                onClick={handleRemove}
                className="rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 font-semibold py-1.5 px-3 text-xs inline-flex items-center gap-1"
              >
                <Trash2 className="h-3.5 w-3.5" /> Remove
              </button>
            </div>
            <p className="text-[10px] text-imperial-500 leading-relaxed">
              This single photograph links permanently to your unique Student ID and appears automatically on your profile, attendance sheet, online exam portal, admit card, result card, and certificates.
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
