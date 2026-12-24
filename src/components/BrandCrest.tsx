import React from 'react';

export function BrandCrest({ className = 'w-10 h-10' }: { className?: string }) {
  return (
    <img
      src="/images/imperial-express-emblem.png"
      alt="The Imperial Express emblem"
      className={`object-contain rounded-md bg-white p-0.5 shadow-sm ${className}`}
    />
  );
}

export function BrandLogo({ className = 'h-12 w-auto' }: { className?: string }) {
  return (
    <img
      src="/images/imperial-express-logo.png"
      alt="THE IMPERIAL EXPRESS"
      className={`object-contain ${className}`}
    />
  );
}
