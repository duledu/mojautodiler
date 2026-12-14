-- AlterEnum
ALTER TYPE "AdminRole" ADD VALUE IF NOT EXISTS 'BLOG_EDITOR';

-- AlterTable
ALTER TABLE "AdminUser"
    ADD COLUMN "mustChangePassword" BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN "passwordUpdatedAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "BlogPost"
    ADD COLUMN "tags" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    ADD COLUMN "workingDraft" JSONB,
    ADD COLUMN "workingDraftUpdatedAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "BlogPostRevision" (
    "id" TEXT NOT NULL,
    "postId" TEXT NOT NULL,
    "revisionNumber" INTEGER NOT NULL,
    "action" TEXT NOT NULL DEFAULT 'save',
    "status" "BlogPostStatus" NOT NULL,
    "publishedAt" TIMESTAMP(3),
    "title" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "excerpt" TEXT NOT NULL,
    "content" TEXT NOT NULL,
    "featuredImage" TEXT,
    "featuredImageAlt" TEXT,
    "seoTitle" TEXT,
    "metaDescription" TEXT,
    "ogImage" TEXT,
    "canonicalUrl" TEXT,
    "noindex" BOOLEAN NOT NULL DEFAULT false,
    "authorName" TEXT NOT NULL,
    "categoryId" TEXT,
    "tags" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    "createdByEmail" TEXT,
    "createdByName" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BlogPostRevision_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "BlogPostRevision_postId_revisionNumber_key" ON "BlogPostRevision"("postId", "revisionNumber");

-- CreateIndex
CREATE INDEX "BlogPostRevision_postId_createdAt_idx" ON "BlogPostRevision"("postId", "createdAt");

-- AddForeignKey
ALTER TABLE "BlogPostRevision" ADD CONSTRAINT "BlogPostRevision_postId_fkey" FOREIGN KEY ("postId") REFERENCES "BlogPost"("id") ON DELETE CASCADE ON UPDATE CASCADE;
