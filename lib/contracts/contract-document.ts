/**
 * HTML corporativo de contrato (vista previa / impresión).
 * Misma fuente textual que el PDF borrador (filledBody del preview).
 * No inventa cláusulas; no muestra rutas internas ni variables técnicas.
 */

import type { ContractPreviewModel } from '@/lib/contracts/types';

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function bodyToHtmlParagraphs(filledBody: string): string {
  const blocks = filledBody
    .replace(/\r\n/g, '\n')
    .split(/\n{2,}/)
    .map((b) => b.trim())
    .filter(Boolean);
  return blocks
    .map((block) => {
      const lines = escapeHtml(block).replace(/\n/g, '<br/>');
      return `<p class="block">${lines}</p>`;
    })
    .join('\n');
}

export function buildContractDocumentHtml(
  preview: ContractPreviewModel
): string {
  const title = `Contrato ${preview.quoteReference ?? preview.quoteId.slice(0, 8)}`;
  const draftBanner = preview.isDraft
    ? `<div class="draft">BORRADOR — No firmable · Sin cobros · Sin activación automática · Aprobación jurídica pendiente</div>`
    : '';
  const testBanner = preview.internalTestMark
    ? `<div class="draft">${escapeHtml(preview.internalTestMark)}</div>`
    : '';

  const missing =
    preview.missingFields.filter((m) => m.required).length > 0
      ? `<div class="note"><strong>Campos pendientes:</strong> ${preview.missingFields
          .filter((m) => m.required)
          .map((m) => escapeHtml(m.label))
          .join('; ')}</div>`
      : '';

  return `<!DOCTYPE html>
<html lang="es">
<head>
<meta charset="utf-8"/>
<title>${escapeHtml(title)}</title>
<style>
  @page { size: A4; margin: 16mm 14mm; }
  * { box-sizing: border-box; }
  body {
    margin: 0;
    font-family: "Source Serif 4", "Iowan Old Style", "Palatino Linotype", Palatino, Georgia, serif;
    color: #1a2332;
    background: #f4f6f8;
    line-height: 1.55;
  }
  .sheet {
    max-width: 210mm;
    margin: 0 auto;
    background: #fff;
    padding: 18mm 16mm 20mm;
    min-height: 297mm;
  }
  .brand {
    display: flex;
    align-items: center;
    gap: 12px;
    margin-bottom: 18px;
    border-bottom: 2px solid #2EC4C7;
    padding-bottom: 12px;
  }
  .brand img { width: 48px; height: 48px; border-radius: 50%; object-fit: contain; }
  .brand h1 {
    margin: 0;
    font-size: 20px;
    font-weight: 700;
    letter-spacing: 0.02em;
    color: #0F7A7E;
  }
  .meta {
    font-family: "Segoe UI", system-ui, sans-serif;
    font-size: 12px;
    color: #5a6570;
    margin: 0 0 14px;
  }
  .draft {
    font-family: "Segoe UI", system-ui, sans-serif;
    background: #fff7e6;
    border: 1px solid #f0c36d;
    color: #7a4e00;
    font-weight: 700;
    font-size: 12px;
    letter-spacing: 0.04em;
    text-transform: uppercase;
    padding: 10px 12px;
    margin-bottom: 16px;
    border-radius: 6px;
  }
  .note {
    font-family: "Segoe UI", system-ui, sans-serif;
    font-size: 12px;
    background: #f0f7f8;
    border: 1px solid #c5e4e6;
    padding: 10px 12px;
    margin-bottom: 16px;
    border-radius: 6px;
  }
  .block {
    margin: 0 0 12px;
    font-size: 13.5px;
    white-space: normal;
  }
  .foot {
    margin-top: 28px;
    padding-top: 10px;
    border-top: 1px solid #d7dee3;
    font-family: "Segoe UI", system-ui, sans-serif;
    font-size: 11px;
    color: #6b7680;
  }
  @media print {
    body { background: #fff; }
    .sheet { padding: 0; max-width: none; min-height: 0; }
  }
</style>
</head>
<body>
  <div class="sheet">
    <div class="brand">
      <img src="/images/logos/farmafacil-logo-512.png" alt="FarmaFácil"/>
      <div>
        <h1>FarmaFácil</h1>
        <p class="meta" style="margin:2px 0 0">${escapeHtml(preview.templateLabel)} · ${escapeHtml(preview.masterTemplateVersion)}</p>
      </div>
    </div>
    ${testBanner}
    ${draftBanner}
    <p class="meta">Presupuesto ${escapeHtml(preview.quoteReference ?? preview.quoteId)} · Snapshot v${preview.snapshotVersion} · ${escapeHtml(preview.pharmacy.legalName || 'Farmacia')}</p>
    ${missing}
    ${bodyToHtmlParagraphs(preview.filledBody)}
    <p class="foot">Documento generado para revisión. Firma definitiva y emisión bloqueadas hasta completar requisitos legales de ReBoTech Solutions S.L. y aprobación jurídica. No activa servicios ni pilotos.</p>
  </div>
</body>
</html>`;
}

export function openContractPrintWindow(html: string): void {
  if (typeof window === 'undefined') return;
  const absolute = html.replace(
    /src="\/images\//g,
    `src="${window.location.origin}/images/`
  );
  const blob = new Blob([absolute], { type: 'text/html;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const win = window.open(url, '_blank', 'width=920,height=1100');
  if (!win) {
    URL.revokeObjectURL(url);
    throw new Error(
      'No se ha podido abrir la ventana de impresión. Revisa el bloqueo de ventanas emergentes.'
    );
  }
  win.focus();
  const revoke = () => {
    try {
      URL.revokeObjectURL(url);
    } catch {
      /* ignore */
    }
  };
  win.addEventListener('load', () => {
    setTimeout(() => {
      try {
        win.print();
      } catch {
        /* ignore */
      }
      setTimeout(revoke, 60_000);
    }, 300);
  });
  setTimeout(() => {
    try {
      if (!win.closed) win.print();
    } catch {
      /* ignore */
    }
  }, 800);
}
