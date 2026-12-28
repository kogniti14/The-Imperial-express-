import React from 'react';
import prisma from '@/lib/prisma';
import { PublicLayout } from '@/components/PublicLayout';
import { PageHero } from '@/components/PageHero';
import { FileText, Download } from 'lucide-react';

export async function ResourceListSection({
  categories,
  title,
  subtitle,
}: {
  categories: string[];
  title: string;
  subtitle: string;
}) {
  const resources = await prisma.resource.findMany({
    where: {
      published: true,
      status: 'PUBLISHED',
      accessLevel: 'PUBLIC',
      category: { in: categories },
    },
    select: {
      id: true,
      title: true,
      category: true,
      classLevel: true,
      subject: true,
      fileUrl: true,
      fileSize: true,
      description: true,
      downloads: true,
    },
    orderBy: [{ subject: 'asc' }, { classLevel: 'asc' }],
  });

  return (
    <PublicLayout>
      <PageHero badge="Academic Resources" title={title} subtitle={subtitle} />
      <section className="py-14">
        <div className="container-page">
          {resources.length === 0 ? (
            <div className="card text-center py-12 text-imperial-600">
              No resources published in this category yet.
            </div>
          ) : (
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-6">
              {resources.map((r) => (
                <div key={r.id} className="card-hover flex flex-col justify-between">
                  <div>
                    <div className="flex items-center justify-between mb-3">
                      <span className="badge-navy">{r.category.replace('_', ' ')}</span>
                      {r.classLevel && <span className="badge-gold">Class {r.classLevel}</span>}
                    </div>
                    <div className="flex items-start gap-3">
                      <FileText className="h-6 w-6 text-gold-600 shrink-0 mt-0.5" />
                      <div>
                        <h3 className="font-semibold text-sm sm:text-base text-imperial-950">{r.title}</h3>
                        <p className="text-xs text-imperial-600 mt-1">{r.description}</p>
                        <div className="text-[11px] text-imperial-400 mt-2">
                          {r.subject} • {r.fileSize || 'PDF'} • {r.downloads} downloads
                        </div>
                      </div>
                    </div>
                  </div>
                  <a href={r.fileUrl} target="_blank" rel="noopener noreferrer" className="btn-outline mt-5 w-full text-xs">
                    <Download className="h-4 w-4" /> Download PDF
                  </a>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>
    </PublicLayout>
  );
}
