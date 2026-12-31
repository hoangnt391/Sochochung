import type { NextConfig } from 'next';

// GitHub Pages serves the static Web client free of charge.
// Authentication, data and permissions still live in Supabase.
const usePages = process.env.DEPLOY_GITHUB_PAGES === '1';
const config: NextConfig = {
 turbopack: { root: process.cwd() + '/../..' },
 ...(usePages ? {
   output: 'export' as const,
   trailingSlash: true,
   basePath: '/Sochochung',
   images: { unoptimized: true }
 } : {})
};
export default config;
