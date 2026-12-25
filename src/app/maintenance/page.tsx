import React from 'react';
import Link from 'next/link';
import { BrandLogo } from '@/components/BrandCrest';
import { evaluateMaintenanceState } from '@/lib/maintenance';
import { Wrench, ShieldAlert, Clock, Mail, Phone } from 'lucide-react';

export const dynamic = 'force-dynamic';

export default async function MaintenancePage() {
  const status = await evaluateMaintenanceState();

  const expectedBack = status.scheduledEndAt
    ? new Date(status.scheduledEndAt).toLocaleString('en-IN', {
        timeZone: status.timezone || 'Asia/Kolkata',
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      })
    : null;

  const isEmergency = status.emergencyLockdown;

  return (
    <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-imperial-950 via-imperial-900 to-imperial-950 px-4 py-12 text-ivory-100 relative overflow-hidden">
      <div className="absolute inset-0 hero-grid-pattern opacity-30 pointer-events-none" />
      <div className="relative w-full max-w-2xl rounded-3xl border border-gold-500/30 bg-white/95 text-imperial-950 shadow-2xl p-8 sm:p-12 text-center space-y-6">
        <BrandLogo className="h-16 w-auto mx-auto" />

        <div className={`mx-auto h-20 w-20 rounded-2xl flex items-center justify-center border ${isEmergency ? 'bg-rose-50 border-rose-200 text-rose-700' : 'bg-gold-50 border-gold-300 text-gold-700'}`}>
          {isEmergency ? <ShieldAlert className="h-10 w-10" /> : <Wrench className="h-10 w-10" />}
        </div>

        <div className="space-y-2">
          <span className={`inline-flex items-center rounded-full px-3.5 py-1 text-[11px] font-bold uppercase tracking-widest border ${isEmergency ? 'bg-rose-100 text-rose-800 border-rose-300' : 'bg-gold-100 text-gold-800 border-gold-300'}`}>
            {isEmergency ? 'Emergency Lockdown Active' : status.isLocked ? 'Maintenance Mode Active' : 'Website Online'}
          </span>
          <h1 className="font-serif text-3xl sm:text-4xl font-bold text-imperial-950">
            {status.heading || 'We Are Currently Under Maintenance'}
          </h1>
          <p className="text-sm sm:text-base text-imperial-600 leading-relaxed max-w-xl mx-auto">
            {status.message}
          </p>
          {status.reason && (
            <p className="text-xs font-semibold text-imperial-500 pt-1">
              Reason: {status.reason}
            </p>
          )}
        </div>

        {expectedBack && (
          <div className="inline-flex items-center gap-2 rounded-xl bg-ivory-100 border border-gold-300 px-5 py-3 text-xs font-bold text-imperial-900">
            <Clock className="h-4 w-4 text-gold-700" />
            Expected Restoration: {expectedBack} ({status.timezone})
          </div>
        )}

        <div className="pt-5 border-t border-ivory-200 flex flex-wrap items-center justify-center gap-5 text-xs text-imperial-700">
          <a href={`mailto:${status.supportEmail}`} className="inline-flex items-center gap-1.5 font-semibold hover:text-gold-700">
            <Mail className="h-4 w-4 text-gold-700" /> {status.supportEmail}
          </a>
          <a href={`tel:${status.supportPhone}`} className="inline-flex items-center gap-1.5 font-semibold hover:text-gold-700">
            <Phone className="h-4 w-4 text-gold-700" /> {status.supportPhone}
          </a>
        </div>

        {!status.isLocked && (
          <div>
            <Link href="/" className="btn-gold text-xs px-6 py-2.5">Return to Homepage</Link>
          </div>
        )}

        <div className="pt-2">
          <Link href="/login" className="text-[11px] font-medium text-imperial-400 hover:text-imperial-700 underline">
            Authorised Super Admin Login
          </Link>
        </div>
      </div>
    </div>
  );
}
