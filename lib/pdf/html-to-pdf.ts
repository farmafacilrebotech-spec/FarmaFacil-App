/**
 * Generador HTML → PDF reutilizable (Chromium).
 * - Local / integración: Google Chrome o CHROME_EXECUTABLE_PATH.
 * - Vercel / serverless: @sparticuz/chromium + puppeteer-core.
 *
 * Nota staging (Fluid Compute): @sparticuz/chromium ≥133 extrae libs AL2023
 * cuando `VERCEL` está definido y Node ≥20. Sin eso falla con libnss3.so.
 */

import type { Browser, LaunchOptions } from 'puppeteer-core';

export type HtmlToPdfOptions = {
  /** Formato de página (por defecto A4). */
  format?: 'A4' | 'Letter';
  /** Márgenes CSS print (mm). Por defecto 0: el HTML corporativo ya define padding. */
  marginMm?: { top?: number; right?: number; bottom?: number; left?: number };
  printBackground?: boolean;
  /** Preferir landscape. */
  landscape?: boolean;
};

export type HtmlToPdfResult = {
  bytes: Uint8Array;
  mimeType: 'application/pdf';
};

function isServerlessRuntime(): boolean {
  return Boolean(
    process.env.VERCEL ||
      process.env.AWS_LAMBDA_FUNCTION_NAME ||
      process.env.AWS_EXECUTION_ENV
  );
}

function localChromeCandidates(): string[] {
  const fromEnv =
    process.env.CHROME_EXECUTABLE_PATH?.trim() ||
    process.env.PUPPETEER_EXECUTABLE_PATH?.trim() ||
    process.env.CHROME_PATH?.trim();
  const list: string[] = [];
  if (fromEnv) list.push(fromEnv);
  if (process.platform === 'darwin') {
    list.push(
      '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
      '/Applications/Chromium.app/Contents/MacOS/Chromium'
    );
  } else if (process.platform === 'linux') {
    list.push(
      '/usr/bin/google-chrome-stable',
      '/usr/bin/google-chrome',
      '/usr/bin/chromium',
      '/usr/bin/chromium-browser'
    );
  } else if (process.platform === 'win32') {
    list.push(
      'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
      'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe'
    );
  }
  return list;
}

async function resolveExecutablePath(): Promise<{
  executablePath: string;
  args: string[];
  headless: boolean | 'shell';
}> {
  if (isServerlessRuntime()) {
    const { existsSync } = await import('node:fs');
    const path = await import('node:path');
    const chromiumMod = await import('@sparticuz/chromium');
    const chromium = chromiumMod.default as typeof chromiumMod.default & {
      setGraphicsMode?: (enabled: boolean) => void;
      headless?: boolean | 'shell';
      executablePath: (input?: string) => Promise<string>;
    };
    // Evita dependencias de GPU; reduce fallos en Fluid Compute.
    chromium.setGraphicsMode?.(false);

    // Si el tracer de Next no empaquetó /bin junto al módulo reubicado,
    // pasar la ruta explícita bajo process.cwd()/node_modules.
    const candidates = [
      path.join(process.cwd(), 'node_modules', '@sparticuz', 'chromium', 'bin'),
      path.join(
        process.cwd(),
        '.next',
        'node_modules',
        '@sparticuz',
        'chromium',
        'bin'
      ),
    ];
    let executablePath: string;
    const binDir = candidates.find((dir) => existsSync(dir));
    if (binDir) {
      executablePath = await chromium.executablePath(binDir);
    } else {
      executablePath = await chromium.executablePath();
    }

    return {
      executablePath,
      args: chromium.args,
      headless: chromium.headless ?? 'shell',
    };
  }

  const { access } = await import('node:fs/promises');
  for (const candidate of localChromeCandidates()) {
    try {
      await access(candidate);
      return {
        executablePath: candidate,
        args: ['--no-sandbox', '--disable-setuid-sandbox', '--font-render-hinting=none'],
        headless: true,
      };
    } catch {
      /* try next */
    }
  }

  throw new Error(
    'No se encontró Chromium/Chrome para generar PDF. Define CHROME_EXECUTABLE_PATH o despliega con @sparticuz/chromium en Vercel.'
  );
}

type BrowserSlot = {
  browser: Browser;
  launchedAt: number;
};

declare global {
  // Reuso entre invocaciones del mismo isolate (Vercel Fluid / warm).
  // eslint-disable-next-line no-var
  var __ffPdfBrowserSlot: BrowserSlot | null | undefined;
  // Mutex de lanzamiento: evita doble Chromium en cold concurrente.
  // eslint-disable-next-line no-var
  var __ffPdfBrowserLaunch: Promise<Browser> | null | undefined;
}

async function launchBrowser(): Promise<Browser> {
  const puppeteer = await import('puppeteer-core');
  const resolved = await resolveExecutablePath();
  const serverlessExtra = isServerlessRuntime()
    ? [
        '--disable-dev-shm-usage',
        '--disable-gpu',
        '--no-zygote',
        '--single-process',
      ]
    : [];
  const options: LaunchOptions = {
    executablePath: resolved.executablePath,
    args: [...resolved.args, ...serverlessExtra],
    headless: resolved.headless,
    acceptInsecureCerts: true,
  };
  return puppeteer.default.launch(options);
}

async function getSharedBrowser(): Promise<{
  browser: Browser;
  reuse: boolean;
}> {
  const existing = globalThis.__ffPdfBrowserSlot;
  if (existing?.browser) {
    try {
      if (existing.browser.connected) {
        return { browser: existing.browser, reuse: true };
      }
    } catch {
      /* relaunch */
    }
    globalThis.__ffPdfBrowserSlot = null;
  }

  if (!globalThis.__ffPdfBrowserLaunch) {
    globalThis.__ffPdfBrowserLaunch = launchBrowser()
      .then((browser) => {
        globalThis.__ffPdfBrowserSlot = {
          browser,
          launchedAt: Date.now(),
        };
        return browser;
      })
      .finally(() => {
        globalThis.__ffPdfBrowserLaunch = null;
      });
  }

  const browser = await globalThis.__ffPdfBrowserLaunch;
  return { browser, reuse: false };
}

/**
 * Renderiza HTML completo (documento) a PDF A4 con Chromium.
 * Pensado para plantillas corporativas autocontenidas (CSS inline + data URI).
 * Reutiliza el browser en el mismo isolate para mitigar cold start.
 */
export async function renderHtmlToPdf(
  html: string,
  options: HtmlToPdfOptions = {},
  attempt = 0
): Promise<HtmlToPdfResult> {
  if (!html?.trim()) {
    throw new Error('HTML vacío: no se puede generar el PDF.');
  }

  const { browser, reuse } = await getSharedBrowser();
  let page;
  try {
    page = await browser.newPage();
    // Plantillas corporativas: CSS/inline + data URI; no esperar red externa.
    await page.setContent(html, {
      waitUntil: 'domcontentloaded',
      timeout: 30_000,
    });
    const margin = options.marginMm ?? {
      top: 0,
      right: 0,
      bottom: 0,
      left: 0,
    };
    const pdf = await page.pdf({
      format: options.format ?? 'A4',
      printBackground: options.printBackground ?? true,
      landscape: options.landscape ?? false,
      preferCSSPageSize: true,
      margin: {
        top: `${margin.top ?? 0}mm`,
        right: `${margin.right ?? 0}mm`,
        bottom: `${margin.bottom ?? 0}mm`,
        left: `${margin.left ?? 0}mm`,
      },
    });
    return {
      bytes: new Uint8Array(pdf),
      mimeType: 'application/pdf',
    };
  } catch (err) {
    // Si el browser reutilizado está roto, descartar y relanzar una vez.
    if (reuse && attempt < 1) {
      try {
        await browser.close();
      } catch {
        /* ignore */
      }
      globalThis.__ffPdfBrowserSlot = null;
      return renderHtmlToPdf(html, options, attempt + 1);
    }
    throw err;
  } finally {
    if (page) {
      await page.close().catch(() => undefined);
    }
    // No cerrar browser compartido (warm).
  }
}

/** Mensaje de usuario a partir de errores de Chromium/puppeteer. */
export function formatHtmlToPdfError(err: unknown): string {
  const msg = err instanceof Error ? err.message : String(err ?? '');
  if (/libnss3|shared libraries|Failed to launch the browser/i.test(msg)) {
    return 'No se ha podido iniciar el motor PDF en el servidor (Chromium). Reintenta en unos segundos; si persiste, avisa a plataforma.';
  }
  if (/No se encontró Chromium/i.test(msg)) {
    return msg;
  }
  if (/timeout|Navigation/i.test(msg)) {
    return 'La generación del PDF ha tardado demasiado. Reintenta.';
  }
  return msg.slice(0, 280) || 'No se ha podido generar el PDF.';
}
