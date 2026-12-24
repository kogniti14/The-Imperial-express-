'use client';

import React, { useEffect } from 'react';
import Link from 'next/link';
import { AlertCircle, RefreshCw, Home } from 'lucide-react';

export default function ErrorPage({ error, reset }: { error: Error; reset: () => void }) {
  useEffect(() => {
    console.error('Portal runtime error:', error);
  }, [error]);

  return (
    <div className="min-h-screen flex items-center justify-center bg-ivory-100 p-6">
      <div className="card max-w-md text-center space-y-4 border-gold-300 shadow-imperial">
        <AlertCircle className="h-12 w-12 text-amber-600 mx-auto" />
        <h1 className="font-serif text-3xl font-bold text-imperial-950">Something went wrong</h1>
        <p className="text-sm text-imperial-600">
          A temporary display error occurred while loading this section. Please try refreshing or return home.
        </p>
        <div className="flex justify-center gap-3 pt-2">
          <button type="button" onClick={() => reset()} className="btn-gold text-xs">
            <RefreshCw className="h-4 w-4" /> Try Again
          </button>
          <Link href="/" className="btn-outline text-xs">
            <Home className="h-4 w-4" /> Home
          </Link>
        </div>
      </div>
    </div>
  );
}
