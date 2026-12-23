import assert from 'node:assert/strict';
import test from 'node:test';

import {
  approvalMessage,
  canApproveRow,
  confirmPreview,
  indicatorCounts,
  internalUseAllowed,
  normalizeReviewPayload,
  proposeCategory,
  publicationAllowed,
  reviewTone,
  rightsPending,
  splitPresentation,
  statusLabel,
  textRightsPending,
  type ReviewImage,
  type ReviewImportMeta,
  type ReviewRow,
} from './review-board.ts';

const meta: ReviewImportMeta = {
  rights: 'unreviewed',
  imageRights: 'unreviewed',
  laboratory: 'Pendiente de identificación',
  actorName: 'SuperAdmin',
  createdAt: '2026-12-23',
  confirmedAt: null,
  status: 'analyzed',
};

function row(partial: Partial<ReviewRow> & { id: string }): ReviewRow {
  return {
    row_index: 0,
    page_label: 'Hoja!5',
    status: 'review',
    match_kind: 'supplier',
    match_ref_id: null,
    medicine_excluded: false,
    confidence: 0.72,
    payload: {
      name: 'Bálsamo ficticio',
      supplierRef: 'OL1001',
      description: 'Descripción de prueba',
      recommendedPrice: '25.80',
      format: '50 ml',
    },
    issues: ['Referencia interna de proveedor sin CN. Permanece en revisión. No se publica.'],
    review_action: null,
    ...partial,
  };
}

const images: ReviewImage[] = [
  { id: 'img-1', row_id: 'r1', file_name: 'image.jpg', image_kind: 'product', quality: 'ok', correspondence: 'matched', selected: true, withdrawn: false },
];

test('un producto sin CN con código de proveedor puede aprobarse', () => {
  assert.equal(canApproveRow(row({ id: 'r1' })), true);
  assert.equal(reviewTone(row({ id: 'r1' }), images), 'yellow');
});

test('los derechos pendientes no dejan filas listas para incorporar', () => {
  const approved = row({ id: 'r1', review_action: 'approved' });
  const counts = indicatorCounts([approved], images, meta);
  assert.equal(rightsPending(meta), true);
  assert.equal(counts.pendingRights, 1);
  assert.equal(counts.ready, 0);
  assert.equal(counts.approved, 1);
  assert.equal(counts.withoutCn, 1);
  assert.equal(counts.withPhoto, 1);
  assert.equal(counts.withDescription, 1);
});

test('el resumen de confirmación no presenta altas bloqueadas como incorporables', () => {
  const preview = confirmPreview([
    row({ id: 'r1', review_action: 'approved' }),
    row({ id: 'r2', status: 'conflict', payload: { name: 'Otro', cn: '400011' } }),
  ], meta, images);
  assert.equal(preview.aprobados, 1);
  assert.equal(preview.altas, 0);
  assert.equal(preview.incorporables, 0);
  assert.equal(preview.bloqueados, 1);
  assert.equal(preview.motivoBloqueo, 'Autorización de textos pendiente');
  assert.equal(preview.conflictos, 1);
  assert.equal(preview.publicacionFarmacias, 0);
  assert.equal(preview.derechosPendientes, true);
});

test('la autorización interna de textos permite incorporar aunque falte publicación', () => {
  const internal: ReviewImportMeta = { ...meta, rights: 'tenant_owned', imageRights: 'unreviewed' };
  const preview = confirmPreview([row({ id: 'r1', review_action: 'approved' })], internal, images);
  assert.equal(textRightsPending(internal), false);
  assert.equal(preview.incorporables, 1);
  assert.equal(preview.altas, 1);
  assert.equal(preview.autorizadosPublicacion, 0);
  assert.equal(preview.pendientesPermisos, 1);
  assert.equal(publicationAllowed('tenant_owned'), false);
  assert.equal(internalUseAllowed('internal_only_attribution_required'), true);
});

test('separa web de la presentación y propone categoría con procedencia', () => {
  assert.deepEqual(splitPresentation('60 cápsulas · web'), { presentation: '60 cápsulas', channel: 'web' });
  const proposal = proposeCategory({
    name: 'SFC - SOFOCOS Sweet by Asun Arias Nº 1',
    description: 'Fórmula para la etapa de la menopausia con cimicífuga y azafrán.',
  });
  assert.equal(proposal?.category, 'Embarazo y maternidad');
  assert.match(proposal?.origin ?? '', /menopausia/i);
  const micellar = proposeCategory({
    name: 'Agua micelar de prueba 500 ml',
    description: 'Agua micelar para limpiar ojos, labios y rostro.',
  });
  assert.equal(micellar?.category, 'Dermocosmética');
  const normalized = normalizeReviewPayload({ format: '30 perlas · web', name: 'D3UP', description: 'Complemento con vitamina D y selenio.' });
  assert.equal(normalized.format, '30 perlas');
  assert.equal(normalized.channel, 'web');
  assert.equal(normalized.categoryProposal, 'Vitaminas y complementos');
});

test('los estados visibles y el aviso de aprobación están en castellano', () => {
  assert.equal(statusLabel('review', null), 'Pendiente');
  assert.equal(statusLabel('review', 'approved'), 'Aprobado');
  assert.equal(statusLabel('conflict', null), 'Conflicto');
  assert.equal(approvalMessage('approve', 17), '17 productos aprobados correctamente');
});
