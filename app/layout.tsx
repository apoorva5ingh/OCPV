import type { Metadata } from 'next';
import Link from 'next/link';
import { Brand } from '../components/Brand';
import { Theme } from '../components/Theme';
import './globals.css';
export const dynamic = 'force-dynamic';
export function generateMetadata(): Metadata {
  const url = new URL(process.env.SITE_URL || 'http://localhost:3000');
  return { metadataBase: url, title: { default: 'OCPV — Media downloader', template: '%s | OCPV' }, description: 'Download authorized YouTube media in available MP4 resolutions or MP3 audio formats.', applicationName: 'OCPV', openGraph: { title: 'OCPV — Media downloader', description: 'Simple media downloads for content you are authorized to download.', url: '/', siteName: 'OCPV', type: 'website', images: [{ url: '/opengraph-image', width: 1200, height: 630, alt: 'OCPV media downloader' }] }, twitter: { card: 'summary_large_image' }, icons: { icon: '/icon.svg' } };
}
export default function Layout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en" suppressHydrationWarning><head><script dangerouslySetInnerHTML={{ __html: "try{document.documentElement.dataset.theme=localStorage.getItem('ocpv-theme')==='light'?'light':'dark'}catch{}" }}/></head><body><a className="skip" href="#main">Skip to content</a><header className="header"><div className="shell header-inner"><Brand/><Theme/></div></header>{children}<footer className="footer"><div className="shell"><nav aria-label="Legal navigation"><Link href="/terms">Terms of Use</Link><Link href="/privacy">Privacy Policy</Link><Link href="/copyright">Copyright / DMCA</Link></nav><p>© 2026 OCPV. All rights reserved. Designed &amp; developed by Apoorva Deep Singh.</p><p className="mt-2">Independent service. Not affiliated with YouTube.</p></div></footer></body></html>;
}
