const path = require('path');

/** Binarios brotli de Chromium: deben llegar al lambda de Vercel. */
const CHROMIUM_TRACE = [
  './node_modules/@sparticuz/chromium/**/*',
  './node_modules/@sparticuz/chromium/bin/**/*',
];

/** @type {import('next').NextConfig} */
const nextConfig = {
  // Permite `NEXT_DIST_DIR=.next-perf-prod` para builds locales sin pisar `.next` del dev.
  distDir: process.env.NEXT_DIST_DIR || '.next',
  eslint: {
    ignoreDuringBuilds: true,
  },
  images: { unoptimized: true },
  // PRE-05C: no reescribir Location 127.0.0.1→localhost en middleware
  // (rompe cookies host-only y Server Actions con Failed to fetch / CORS).
  skipMiddlewareUrlNormalize: true,
  // instrumentation.ts: guard Supabase staging vs producción.
  experimental: {
    instrumentationHook: true,
    // Necesario en Next 13.5 para 'use server' (logout / actions).
    serverActions: true,
    // pdf-parse v2 (pdfjs) no debe empaquetarse en el bundle de server actions.
    // Chromium / puppeteer-core: PRE-05B HTML→PDF en Vercel y server actions.
    serverComponentsExternalPackages: [
      'pdf-parse',
      'puppeteer-core',
      '@sparticuz/chromium',
      'pg',
    ],
    // Clave = ruta App Router. Server Actions no reciben este tracing;
    // la descarga PDF usa /api/commercial/quote-pdf (ver route.ts).
    outputFileTracingIncludes: {
      '/api/commercial/quote-pdf': CHROMIUM_TRACE,
      '/api/commercial/quote-pdf/route': CHROMIUM_TRACE,
      '/presupuestos/[quoteId]': CHROMIUM_TRACE,
      '/*': CHROMIUM_TRACE,
      // FAR-12: manuales del Centro de ayuda (fs.readFile en runtime).
      '/ayuda': ['./docs/manuales/**/*', './docs/pruebas/**/*', './docs/gobernanza/**/*', './docs/releases/**/*'],
      '/ayuda/[docId]': ['./docs/manuales/**/*', './docs/pruebas/**/*', './docs/gobernanza/**/*', './docs/releases/**/*'],
      '/f/[pharmacyId]/ayuda': ['./docs/manuales/**/*'],
      '/f/[pharmacyId]/ayuda/[docId]': ['./docs/manuales/**/*'],
    },
    outputFileTracingRoot: path.join(__dirname),
  },
  webpack: (config, { isServer }) => {
    if (isServer) {
      // Evita que webpack reubique el paquete y pierda /bin.
      config.externals = config.externals || [];
      if (Array.isArray(config.externals)) {
        config.externals.push('@sparticuz/chromium');
        config.externals.push('puppeteer-core');
      }
    }
    return config;
  },
};

module.exports = nextConfig;
