import Link from 'next/link';
import type { ActiveCategorySilos } from '@/lib/seo/silos';

export interface HomepageQuickLinkItem {
  readonly href: string;
  readonly label: string;
}

export function buildHomepageQuickLinks(
  activeCategories: Pick<ActiveCategorySilos, 'brands' | 'models'>,
): readonly HomepageQuickLinkItem[] {
  return [
    ...activeCategories.brands.map((brand) => ({
      href: `/sr/cars/${brand.slug}`,
      label: `Polovni ${brand.displayName}`,
    })),
    ...activeCategories.models.map((model) => ({
      href: `/sr/model/${model.slug}`,
      label: model.fullName.replace(/^Volkswagen\s+/, 'VW '),
    })),
    { href: '/sr/blog/polovni-automobili-iz-svajcarske', label: 'Uvoz iz Švajcarske' },
  ];
}

export default function HomepageQuickLinks({
  activeCategories,
}: {
  readonly activeCategories: Pick<ActiveCategorySilos, 'brands' | 'models'>;
}) {
  const quickLinks = buildHomepageQuickLinks(activeCategories);

  return (
    <nav
      aria-label="Popularne kategorije polovnih automobila"
      className="mb-6 flex flex-wrap items-center gap-2"
    >
      {quickLinks.map((item) => (
        <Link
          key={item.href}
          href={item.href}
          className="inline-flex items-center rounded-full border border-[var(--color-border)] bg-white px-3.5 py-1.5 text-xs font-bold text-[var(--color-text-muted)] transition hover:border-[var(--accent-border)] hover:bg-[var(--accent-soft)] hover:text-[var(--accent-dark)]"
        >
          {item.label}
        </Link>
      ))}
    </nav>
  );
}
