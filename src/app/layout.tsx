import type { Metadata } from 'next';
import './globals.css';
import { AiAssistantWidget } from '@/components/AiAssistantWidget';
import prisma from '@/lib/prisma';

const GOOGLE_FONTS_HREF =
  'https://fonts.googleapis.com/css2?family=Cormorant+Garamond:wght@500;600;700&family=Plus+Jakarta+Sans:wght@400;500;600;700&display=swap';

const gMeta = globalThis as unknown as {
  __ieAdSenseMetaCache?: { value: string | null; expiresAt: number };
};

export async function generateMetadata(): Promise<Metadata> {
  let adsenseMeta: string | null = null;
  const now = Date.now();
  if (gMeta.__ieAdSenseMetaCache && gMeta.__ieAdSenseMetaCache.expiresAt > now) {
    adsenseMeta = gMeta.__ieAdSenseMetaCache.value;
  } else {
    try {
      const cfg = await prisma.adSenseConfig.findUnique({
        where: { id: 'default' },
        select: { verificationMetaTag: true, adClientId: true },
      });
      adsenseMeta = cfg?.verificationMetaTag || cfg?.adClientId || null;
      gMeta.__ieAdSenseMetaCache = { value: adsenseMeta, expiresAt: now + 60_000 };
    } catch {
      // Non-blocking during initial build before DB exists
    }
  }

  return {
    title: {
      default: 'THE IMPERIAL EXPRESS | National Olympiad & Scholastic Assessment Platform',
      template: '%s | THE IMPERIAL EXPRESS',
    },
    description:
      'THE IMPERIAL EXPRESS is a premier national Olympiad and scholastic assessment council conducting Mathematics, Science, English, Computing, General Knowledge, and Social Studies examinations for Classes 4 to 9.',
    keywords: [
      'The Imperial Express',
      'Olympiad Examinations India',
      'Scholastic Assessment',
      'IEMO',
      'IESO',
      'IEEO',
      'IECO',
      'Student Olympiad Registration',
      'School Bulk Registration',
    ],
    openGraph: {
      title: 'THE IMPERIAL EXPRESS | National Olympiad & Scholastic Assessment Council',
      description:
        'Cultivating analytical brilliance, institutional distinction, and verifiable national academic excellence across Classes 4 to 9.',
      type: 'website',
      locale: 'en_IN',
      siteName: 'THE IMPERIAL EXPRESS',
    },
    ...(adsenseMeta ? { other: { 'google-adsense-account': adsenseMeta } } : {}),
  };
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  const orgSchema = {
    '@context': 'https://schema.org',
    '@type': 'EducationalOrganization',
    name: 'THE IMPERIAL EXPRESS',
    description: 'National Olympiad & Scholastic Assessment Council for Classes 4 to 9.',
    email: 'info@theimperialexpress.com',
    telephone: '+91-9217106881',
    address: {
      '@type': 'PostalAddress',
      streetAddress: 'Imperial Academic Bhawan, Plot 14, Institutional Area, Vasant Kunj',
      addressLocality: 'New Delhi',
      postalCode: '110070',
      addressCountry: 'IN',
    },
  };

  return (
    <html lang="en">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link rel="stylesheet" href={GOOGLE_FONTS_HREF} />
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(orgSchema) }}
        />
      </head>
      <body className="min-h-screen flex flex-col bg-ivory-100 text-imperial-900">
        {children}
        <AiAssistantWidget />
      </body>
    </html>
  );
}
