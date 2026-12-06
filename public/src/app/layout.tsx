import type { Metadata } from 'next';
import { pageMetadata } from '../domain/seo';
import { SiteHeader } from '../components/SiteHeader';
import { SiteFooter } from '../components/SiteFooter';
import './globals.css';

export const dynamic = 'force-dynamic';
/** Site-wide defaults only. A canonical here would be inherited by every page without its own (404, advertising), so each page sets its own. */
export function generateMetadata(): Metadata {
  const meta = pageMetadata('Бизнес Афиша — деловые мероприятия Новосибирска', 'Находите встречи, конференции и события для развития бизнеса.', '/');
  return { ...meta, alternates: undefined, openGraph: { ...meta.openGraph, url: undefined } } as Metadata;
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return <html lang="ru"><body>
    <a className="skip-link" href="#main">Перейти к содержимому</a>
    <SiteHeader />
    {children}
    <SiteFooter />
  </body></html>;
}
