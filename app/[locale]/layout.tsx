import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { isValidLocale, getTranslations } from '@/lib/i18n';
import { getDealerSettings } from '@/lib/db/settings';
import { getActiveCategorySilos } from '@/lib/db/vehicles';
import Header from '@/components/layout/Header';
import Footer from '@/components/layout/Footer';
import LocaleChrome from '@/components/layout/LocaleChrome';

export function generateStaticParams() {
  return [{ locale: 'sr' }];
}

// Single-language Serbian platform (Albanian /sq version retired via permanent 308 redirects).
export async function generateMetadata(): Promise<Metadata> {
  return {
    openGraph: { locale: 'sr_RS' },
  };
}

export default async function LocaleLayout({
  children,
  params,
}: {
  readonly children: React.ReactNode;
  readonly params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  if (locale !== 'sr' || !isValidLocale(locale)) notFound();

  const t = getTranslations(locale);
  const [dealer, activeCategories] = await Promise.all([
    getDealerSettings(),
    getActiveCategorySilos(),
  ]);

  return (
    <LocaleChrome
      locale={locale}
      header={<Header locale={locale} t={t} dealer={dealer} />}
      footer={
        <Footer
          locale={locale}
          t={t}
          dealer={dealer}
          activeBrands={activeCategories.brands}
          activeModels={activeCategories.models}
        />
      }
    >
      {children}
    </LocaleChrome>
  );
}
