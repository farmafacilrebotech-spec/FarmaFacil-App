/**
 * Reglas de incorporación de un efecto o accesorio del nomenclátor.
 * No clasifica parafarmacia, no fabrica EAN y separa el precio de financiación.
 */

export const NOMENCLATOR_CLASS = 'SNS_ACCESSORY' as const;
export const NOMENCLATOR_SOURCE = 'nomenclator_sns' as const;
export const NOMENCLATOR_EDITION = '2026-11';

export type NomenclatorRawRow = {
  cn: string;
  name: string;
  drugType: string;
  genericName: string;
  laboratoryCode: string;
  laboratoryName: string;
  status: string;
  listedOn: string;
  contribution: string;
  pvpWithVat: string;
  referencePrice: string;
};

export type NomenclatorAccessoryRecord = {
  cn: string;
  officialName: string;
  genericName: string;
  laboratoryCode: string;
  laboratoryName: string;
  listedOn: string;
  regulatoryClass: typeof NOMENCLATOR_CLASS;
  source: typeof NOMENCLATOR_SOURCE;
  validationStatus: 'pending';
  publicationStatus: 'internal';
  financingNotPharmacyPrice: {
    beneficiaryContribution: string;
    pvpWithVat: string;
    referencePrice: string;
  };
};

export type NomenclatorDecision =
  | { include: true; record: NomenclatorAccessoryRecord }
  | { include: false; reason: 'medicine' | 'not_active' | 'incomplete' | 'cn_format' };

const CN = /^\d{6,7}$/;

export function decideNomenclatorRow(row: NomenclatorRawRow): NomenclatorDecision {
  const cn = row.cn.trim();
  const name = row.name.trim();
  const laboratoryName = row.laboratoryName.trim();
  if (row.drugType.trim() !== '') return { include: false, reason: 'medicine' };
  if (!name || !laboratoryName) return { include: false, reason: 'incomplete' };
  if (row.status.trim().toUpperCase() !== 'ALTA') return { include: false, reason: 'not_active' };
  if (!CN.test(cn)) return { include: false, reason: 'cn_format' };
  return {
    include: true,
    record: {
      cn,
      officialName: name,
      genericName: row.genericName.trim(),
      laboratoryCode: row.laboratoryCode.trim(),
      laboratoryName,
      listedOn: row.listedOn.trim(),
      regulatoryClass: NOMENCLATOR_CLASS,
      source: NOMENCLATOR_SOURCE,
      validationStatus: 'pending',
      publicationStatus: 'internal',
      financingNotPharmacyPrice: {
        beneficiaryContribution: row.contribution.trim(),
        pvpWithVat: row.pvpWithVat.trim(),
        referencePrice: row.referencePrice.trim(),
      },
    },
  };
}
