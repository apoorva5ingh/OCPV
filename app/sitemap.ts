import type { MetadataRoute } from 'next';
export const dynamic = 'force-dynamic';
export default function sitemap(): MetadataRoute.Sitemap { const base = (process.env.SITE_URL || 'http://localhost:3000').replace(/\/$/, ''); return ['', '/terms', '/privacy', '/copyright'].map(p => ({ url: `${base}${p}`, changeFrequency: p ? 'monthly' : 'weekly', priority: p ? .4 : 1 })); }
