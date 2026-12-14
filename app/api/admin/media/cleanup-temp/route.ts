import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { cleanupTempObjects, r2EnvDiagnostics } from '@/lib/r2';
import { requireAdminApiAccess } from '@/lib/admin-auth';
import { extractBlogContentImageUrls } from '@/lib/blog-content';

/**
 * POST /api/admin/media/cleanup-temp
 *
 * Deletes temporary R2 objects under `vehicles/tmp-` that are:
 *   - older than 24 hours
 *   - not referenced in the VehicleMedia table
 *
 * Authentication — ONE of the following must be present:
 *   a) A valid admin session cookie  (for manual calls from the admin UI)
 *   b) Authorization: Bearer ${MEDIA_CLEANUP_SECRET}  (for Vercel / external cron)
 *
 * Returns:
 *   { scanned, deleted, skipped, errors, r2Configured }
 */
export async function POST(request: NextRequest) {
  // ── Auth ───────────────────────────────────────────────────────────────────
  const authResponse = await authorizeCleanup(request);
  if (authResponse) return authResponse;

  // ── R2 preflight ───────────────────────────────────────────────────────────
  const diag = r2EnvDiagnostics();
  const r2Configured = Object.values(diag).every((v) => v !== 'MISSING');

  if (!r2Configured) {
    console.warn('[CLEANUP-TEMP] R2 not configured — returning early:', diag);
    return NextResponse.json({
      scanned: 0, deleted: 0, skipped: 0, errors: [],
      r2Configured: false,
      message: 'R2 is not configured. Set all R2_* env vars to enable cleanup.',
    });
  }

  // ── Fetch saved URLs from DB ────────────────────────────────────────────────
  // These are all URLs that are genuinely persisted; they must never be deleted.
  let savedUrls: Set<string>;
  try {
    savedUrls = await loadSavedUrls();
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error('[CLEANUP-TEMP] Failed to load saved URLs:', msg);
    return NextResponse.json({ error: `DB error: ${msg}` }, { status: 500 });
  }

  // ── Run cleanup ────────────────────────────────────────────────────────────
  console.info(`[CLEANUP-TEMP] Starting cleanup — ${savedUrls.size} saved URLs protected`);
  const result = await cleanupTempObjects(savedUrls);

  return NextResponse.json({ ...result, r2Configured: true });
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

/** Returns null when authorized (cron Bearer secret OR full ADMIN/MANAGER session), else 401/403 response. */
async function authorizeCleanup(request: NextRequest): Promise<NextResponse | null> {
  // Path 1: cron / external caller — Bearer token
  const cleanupSecret = process.env.MEDIA_CLEANUP_SECRET?.trim();
  const authHeader    = request.headers.get('authorization') ?? '';
  if (cleanupSecret && authHeader === `Bearer ${cleanupSecret}`) return null;

  // Path 2: admin UI — full admin session required (BLOG_EDITOR gets 403)
  const access = await requireAdminApiAccess(request, 'full');
  return access.ok ? null : access.response;
}

/**
 * Returns a Set of every public URL currently stored in VehicleMedia,
 * Vehicle.images (denormalised cache), and BlogPost media fields as a safety net.
 */
async function loadSavedUrls(): Promise<Set<string>> {
  const [mediaRows, vehicleRows] = await Promise.all([
    prisma.vehicleMedia.findMany({ select: { url: true } }),
    prisma.vehicle.findMany({ select: { images: true } }),
  ]);

  const urls = new Set<string>();
  for (const { url } of mediaRows) urls.add(url);
  for (const { images } of vehicleRows) {
    for (const url of images) urls.add(url);
  }

  // Also protect saved blog post image URLs (featured, OG, and inline images).
  // Wrapped in try/catch so cleanup continues to work even before the blog
  // database migration is applied in an environment.
  try {
    const blogRows = await prisma.blogPost.findMany({
      select: {
        featuredImage: true,
        ogImage: true,
        content: true,
      },
    });
    for (const row of blogRows) {
      if (row.featuredImage) urls.add(row.featuredImage);
      if (row.ogImage) urls.add(row.ogImage);
      for (const inlineUrl of extractBlogContentImageUrls(row.content)) {
        urls.add(inlineUrl);
      }
    }
  } catch {
    // BlogPost table may not exist yet prior to migration deployment; ignore safely.
  }

  return urls;
}
