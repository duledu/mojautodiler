import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { prisma } from '../../../lib/prisma';
import { serializeBlogContent, parseBlogContent } from '../../../lib/blog-content';
import BlogContentRenderer from '../../../components/blog/BlogContentRenderer';

interface ManifestArticle {
  trackingId: string;
  slug: string;
  astFile: string;
  title: string;
  excerpt: string;
  seoTitle: string;
  metaDescription: string;
  canonicalUrl: string;
  featuredImage: string;
  ogImage: string;
  featuredImageR2Key: string;
  featuredImageAlt: string;
  categorySlug: string;
  relatedBrand: string | null;
  affiliateCtaEnabled: boolean;
  affiliatePlacement: 'none' | 'inline' | 'bottom' | 'both';
  affiliateLabel: string | null;
}

interface Manifest {
  articles: ManifestArticle[];
}

const FORBIDDEN_PHRASES = [
  'MojAutoDiler ostvaruje posredničku naknadu',
  'MojAutoDiler ostvaruje proviziju',
  'MojAutoDiler ostvaruje naknadu',
  'Napomena o partnerstvu',
  'Transparentnost partnerstva',
  'Partnerska transparentnost',
  'posredničku naknadu',
];

async function run() {
  if (!process.argv.includes('--confirm-seed')) {
    throw new Error('Safety guard: pass --confirm-seed to write DRAFT posts.');
  }

  const baseDir = __dirname;
  const manifest = JSON.parse(
    fs.readFileSync(path.join(baseDir, 'manifest.json'), 'utf8'),
  ) as Manifest;

  const categoriesToEnsure = [
    { slug: 'saveti-za-kupovinu', name: 'Saveti za kupovinu' },
    { slug: 'bezbednost-i-provera', name: 'Bezbednost i provera' },
  ];

  const categoryMap = new Map<string, string>();
  for (const cat of categoriesToEnsure) {
    const record = await prisma.blogCategory.upsert({
      where: { slug: cat.slug },
      update: {},
      create: { slug: cat.slug, name: cat.name },
    });
    categoryMap.set(cat.slug, record.id);
  }

  const results: Array<Record<string, unknown>> = [];

  for (const item of manifest.articles) {
    const rawAst = fs.readFileSync(path.join(baseDir, item.astFile), 'utf8');
    const parsedDoc = JSON.parse(rawAst);
    const serialized = serializeBlogContent(parsedDoc);
    const validatedDoc = parseBlogContent(serialized);

    // Enforce zero em dashes across metadata and content
    const allFields = [
      item.title,
      item.excerpt,
      item.seoTitle,
      item.metaDescription,
      item.featuredImageAlt,
      serialized,
    ].join('\n');
    if (allFields.includes('\u2014')) {
      throw new Error(`Em dash detected in ${item.slug}`);
    }

    for (const phrase of FORBIDDEN_PHRASES) {
      if (allFields.includes(phrase)) {
        throw new Error(`Forbidden affiliate phrase "${phrase}" detected in ${item.slug}`);
      }
    }

    const html = renderToStaticMarkup(
      React.createElement(BlogContentRenderer, { document: validatedDoc }),
    );
    if (!html.includes('<h2') || html.length < 2500) {
      throw new Error(`Rendered HTML validation failed for ${item.slug} (len=${html.length})`);
    }
    if (item.slug.includes('used-cars-doctor')) {
      const imgCount = (html.match(/<img /g) || []).length;
      if (imgCount !== 3) {
        throw new Error(`Expected 3 inline screenshots in ${item.slug}, found ${imgCount}`);
      }
    }

    const existing = await prisma.blogPost.findUnique({
      where: {
        locale_slug: {
          locale: 'sr',
          slug: item.slug,
        },
      },
    });

    const data = {
      slug: item.slug,
      locale: 'sr',
      title: item.title,
      excerpt: item.excerpt,
      content: serialized,
      featuredImage: item.featuredImage,
      ogImage: item.ogImage,
      featuredImageAlt: item.featuredImageAlt,
      featuredImageR2Key: item.featuredImageR2Key,
      seoTitle: item.seoTitle,
      metaDescription: item.metaDescription,
      canonicalUrl: item.canonicalUrl,
      authorName: 'Moj Auto Diler',
      status: 'DRAFT' as const,
      publishedAt: null,
      noindex: true,
      categoryId: categoryMap.get(item.categorySlug) ?? null,
      relatedBrand: item.relatedBrand,
      affiliateCtaEnabled: item.affiliateCtaEnabled,
      affiliatePlacement: item.affiliatePlacement,
      affiliateLabel: item.affiliateLabel,
    };

    const saved = existing
      ? await prisma.blogPost.update({ where: { id: existing.id }, data })
      : await prisma.blogPost.create({ data });

    results.push({
      trackingId: item.trackingId,
      id: saved.id,
      slug: saved.slug,
      status: saved.status,
      categorySlug: item.categorySlug,
      blocks: validatedDoc.blocks.length,
      htmlLength: html.length,
      previewUrl: `/sr/admin/blog/${saved.id}/preview`,
    });
  }

  console.log('SEEDED_BATCH3:', JSON.stringify(results, null, 2));
}

run()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
