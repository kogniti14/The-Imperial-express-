import React from 'react';
import prisma from '@/lib/prisma';
import { PublicLayout } from '@/components/PublicLayout';
import { PageHero } from '@/components/PageHero';

export const dynamic = 'force-dynamic';

export default async function GalleryPage() {
  const items = await prisma.galleryItem.findMany({ where: { published: true }, orderBy: { sortOrder: 'asc' } });
  return (
    <PublicLayout>
      <PageHero badge="Moments of Excellence" title="Gallery" subtitle="Highlights from annual felicitation ceremonies, partner school conclaves, workshops, and national examination halls." />
      <section className="py-14">
        <div className="container-page grid sm:grid-cols-2 lg:grid-cols-3 gap-6">
          {items.map((g) => (
            <div key={g.id} className="card p-0 overflow-hidden hover:border-gold-400 hover:shadow-imperial transition">
              <img src={g.imageUrl} alt={g.title} className="w-full h-52 object-cover bg-imperial-950" />
              <div className="p-5">
                <div className="flex items-center justify-between mb-1.5">
                  <span className="badge-gold">{g.category}</span>
                  <span className="text-xs text-imperial-400">{g.eventDate}</span>
                </div>
                <h3 className="font-serif text-xl font-bold text-imperial-950">{g.title}</h3>
                {g.caption && <p className="text-xs text-imperial-600 mt-1">{g.caption}</p>}
              </div>
            </div>
          ))}
        </div>
      </section>
    </PublicLayout>
  );
}
