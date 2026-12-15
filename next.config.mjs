import { execSync } from 'child_process';
import { readFileSync, existsSync } from 'fs';

// Capture git info at build time
function getGitInfo() {
  // Prefer build-provided metadata to avoid requiring git in containers.
  try {
    if (existsSync('./git-info.json')) {
      try {
        return JSON.parse(readFileSync('./git-info.json', 'utf8'));
      } catch (e2) { /* ignore */ }
    }

    if (process.env.SOURCE_COMMIT || process.env.GIT_COMMIT_SHA || process.env.GIT_COMMIT_MESSAGE || process.env.GIT_COMMIT_DATE) {
      return {
        sha: process.env.SOURCE_COMMIT || process.env.GIT_COMMIT_SHA || 'unknown',
        message: process.env.GIT_COMMIT_MESSAGE || 'unknown',
        date: process.env.GIT_COMMIT_DATE || new Date().toISOString(),
      };
    }

    const sha = execSync('git rev-parse HEAD', { encoding: 'utf8' }).trim();
    const message = execSync('git log -1 --pretty=%B', { encoding: 'utf8' }).trim();
    const date = execSync('git log -1 --pretty=%ci', { encoding: 'utf8' }).trim();
    return { sha, message, date };
  } catch (e) {
    return {
      sha: 'unknown',
      message: 'unknown',
      date: new Date().toISOString(),
    };
  }
}

const gitInfo = getGitInfo();

/** @type {import('next').NextConfig} */
const nextConfig = {
  output: 'standalone',
  // Pages that list transactions (counterparty names, companies, lenders) stay
  // out of search engines: nobody should land here by searching for a name.
  // robots.txt keeps allowing the crawl so the crawler sees this header.
  async headers() {
    const noindex = [{ key: 'X-Robots-Tag', value: 'noindex, nofollow' }];
    return [
      '/2023-2024',
      '/2023-2024/:path*',
      '/:year(\\d{4})/transactions',
      '/:year(\\d{4})/transactions/:path*',
      '/:year(\\d{4})/:month(\\d{2})/transactions',
      '/:year(\\d{4})/:month(\\d{2})/transactions/:path*',
      '/:year(\\d{4})/finance',
      '/:year(\\d{4})/finance/:path*',
      '/:year(\\d{4})/:month(\\d{2})/finance',
      '/:year(\\d{4})/:month(\\d{2})/finance/:path*',
      '/:year(\\d{4})/events/:path*',
      '/collectives/:path+',
      '/debt',
      '/finance/stripe',
      // The year in review ranks customers and vendors by name.
      '/2026/report',
      '/2026/report/:path*',
      // Updates to members are for members only.
      '/members/updates/:path*',
    ].map((source) => ({ source, headers: noindex }));
  },
  // The 2026 year in review is a static page in public/2026/report/.
  async rewrites() {
    return [{ source: '/2026/report', destination: '/2026/report/index.html' }]
  },
  async redirects() {
    return [
      // The old data docs pointed agents at /data and /api, which are not public.
      { source: '/DATA.md', destination: '/opendata', permanent: true },
      // One place to apply for a membership.
      { source: '/apply', destination: '/membership', permanent: true },
    ]
  },
  typescript: {
    ignoreBuildErrors: true,
  },
  images: {
    loader: 'custom',
    loaderFile: './src/lib/image-loader.mjs',
    remotePatterns: [
      {
        protocol: 'https',
        hostname: '**',
      },
      {
        protocol: 'http',
        hostname: '**',
      }
    ],
    formats: ['image/avif', 'image/webp'],
    unoptimized: false,
  },
  // Expose git info as build-time environment variables
  env: {
    NEXT_PUBLIC_GIT_SHA: gitInfo.sha,
    NEXT_PUBLIC_GIT_MESSAGE: gitInfo.message,
    NEXT_PUBLIC_GIT_DATE: gitInfo.date,
    NEXT_PUBLIC_BUILD_TIME: new Date().toISOString(),
  },
}

export default nextConfig
