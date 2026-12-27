'use client';

import React, { useState } from 'react';
import { User, CheckCircle2, Clock, XCircle } from 'lucide-react';

export function StudentPhotoAvatar({
  studentUid,
  hasPhoto,
  photoUpdatedAt,
  photoStatus,
  name,
  size = 'md',
  showStatus = false,
  className = '',
}: {
  studentUid?: string | null;
  hasPhoto?: boolean | string | null;
  photoUpdatedAt?: string | Date | null;
  photoStatus?: string | null;
  name?: string;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  showStatus?: boolean;
  className?: string;
}) {
  const [imgFailed, setImgFailed] = useState(false);

  const dims: Record<string, string> = {
    xs: 'w-8 h-10',
    sm: 'w-10 h-12',
    md: 'w-12 h-16',
    lg: 'w-20 h-24',
    xl: 'w-28 h-36',
  };

  const ver = photoUpdatedAt ? new Date(photoUpdatedAt).getTime() : 1;
  const src =
    studentUid && hasPhoto && !imgFailed
      ? `/api/students/${encodeURIComponent(studentUid)}/photo?v=${Number.isNaN(ver) ? 1 : ver}`
      : null;

  const st = (photoStatus || (hasPhoto ? 'PENDING' : 'PENDING')).toUpperCase();

  return (
    <div className={`inline-flex flex-col items-center gap-1 shrink-0 ${className}`}>
      <div
        className={`${dims[size]} rounded-lg overflow-hidden border border-ivory-300 bg-ivory-100 flex items-center justify-center relative shadow-sm`}
      >
        {src ? (
          <img
            src={src}
            alt={name ? `${name} passport photograph` : 'Student passport photograph'}
            loading="lazy"
            onError={() => setImgFailed(true)}
            className="w-full h-full object-cover object-top"
          />
        ) : (
          <div className="flex flex-col items-center justify-center text-imperial-400 p-1 text-center">
            <User className={size === 'xs' || size === 'sm' ? 'h-4 w-4' : 'h-6 w-6'} />
            {(size === 'lg' || size === 'xl') && (
              <span className="text-[9px] font-bold uppercase leading-tight mt-0.5">
                Photo<br />Pending
              </span>
            )}
          </div>
        )}
      </div>

      {showStatus && (
        <span
          className={`inline-flex items-center gap-0.5 rounded-full px-1.5 py-0.5 text-[9px] font-bold uppercase border whitespace-nowrap ${
            !hasPhoto
              ? 'bg-amber-50 text-amber-800 border-amber-300'
              : st === 'VERIFIED'
              ? 'bg-emerald-50 text-emerald-700 border-emerald-300'
              : st === 'REJECTED'
              ? 'bg-rose-50 text-rose-700 border-rose-300'
              : 'bg-sky-50 text-sky-700 border-sky-300'
          }`}
        >
          {!hasPhoto ? (
            <><Clock className="h-2.5 w-2.5" /> Photo Pending</>
          ) : st === 'VERIFIED' ? (
            <><CheckCircle2 className="h-2.5 w-2.5" /> Verified</>
          ) : st === 'REJECTED' ? (
            <><XCircle className="h-2.5 w-2.5" /> Rejected</>
          ) : (
            <><Clock className="h-2.5 w-2.5" /> Pending Review</>
          )}
        </span>
      )}
    </div>
  );
}
