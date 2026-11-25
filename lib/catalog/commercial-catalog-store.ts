/**
 * Repositorio en memoria de la identidad comercial.
 * Sirve a los tests y al diseño del servicio. La persistencia autorizada es la migración 107.
 */

import {
  acceptBarcode,
  assertCustomerVisibleAllowed,
  assertPublicationAttempt,
  classFromReceta,
  classifyWithoutCimaMatch,
  regulatoryWinner,
  sourceByCode,
  type CommercializationStatus,
  type RegulatoryClass,
  type SourceCode,
  type ValidationStatus,
} from './commercial-identity.ts';

export type Actor =
  | { kind: 'platform'; canRead: boolean; canWrite: boolean }
  | {
      kind: 'pharmacy';
      pharmacyId: string;
      permissions: ReadonlyArray<'catalog.view' | 'catalog.manage'>;
    }
  | { kind: 'anonymous' };

export type PharmacyProductRecord = {
  id: string;
  pharmacyId: string;
  name: string;
  price: number;
  stock: number;
  commercialRefId: string | null;
};

export type CommercialRefRecord = {
  id: string;
  medicineId: string | null;
  genericTypeId: string | null;
  displayName: string;
  brand: string | null;
  laboratoryName: string | null;
  formatLabel: string | null;
  familyLabel: string | null;
  subfamilyLabel: string | null;
  regulatoryClass: RegulatoryClass;
  validationStatus: ValidationStatus;
  publicationStatus: 'internal';
  commercializationStatus: CommercializationStatus;
  legalPublicationGrant: false;
  classSource: SourceCode | null;
};

export type MedicineRecord = {
  id: string;
  nregistro: string;
  activeIngredients: string | null;
  dose: string | null;
  pharmaceuticalForm: string | null;
  atcCode: string | null;
  prescriptionConditions: string | null;
  authorizationStatus: string;
  commercializationStatus: CommercializationStatus;
};

export type IdentifierRecord = {
  id: string;
  commercialRefId: string | null;
  medicineId: string | null;
  scheme: string;
  value: string;
  issuer: string | null;
  source: SourceCode;
};

export type SourceFact = {
  commercialRefId: string | null;
  medicineId: string | null;
  source: SourceCode;
  fieldName: string;
  value: unknown;
  observedAt: string;
};

export type BindingRecord = {
  pharmacyId: string;
  commercialRefId: string;
  pharmacyProductId: string | null;
  internalRef: string | null;
  customerVisible: false;
};

export type RegisterCommercialInput = {
  cn: string;
  displayName: string;
  source: SourceCode;
  receta?: boolean | null;
  /** Solo si la fuente afirma parafarmacia y no hay medicamento CIMA. */
  explicitParapharmacy?: boolean;
  nregistro?: string | null;
  brand?: string | null;
  laboratoryName?: string | null;
  formatLabel?: string | null;
  familyLabel?: string | null;
  subfamilyLabel?: string | null;
  genericTypeId?: string | null;
  ean?: string | null;
  manufacturerRef?: string | null;
  distributorRef?: string | null;
  pmsRef?: string | null;
  issuer?: string | null;
  commercializationStatus?: CommercializationStatus;
  activeIngredients?: string | null;
  dose?: string | null;
  pharmaceuticalForm?: string | null;
  atcCode?: string | null;
  prescriptionConditions?: string | null;
  observedAt?: string;
};

function assertPlatformWrite(actor: Actor): void {
  if (!(actor.kind === 'platform' && actor.canWrite)) {
    throw new Error('catalog_master_write_forbidden');
  }
}

function canReadRef(actor: Actor, refId: string, bindings: BindingRecord[]): boolean {
  if (actor.kind === 'platform' && actor.canRead) return true;
  if (actor.kind !== 'pharmacy') return false;
  if (!actor.permissions.includes('catalog.view')) return false;
  return bindings.some(
    (binding) =>
      binding.commercialRefId === refId && binding.pharmacyId === actor.pharmacyId
  );
}

export class CommercialCatalogStore {
  readonly medicines = new Map<string, MedicineRecord>();
  readonly refs = new Map<string, CommercialRefRecord>();
  readonly identifiers: IdentifierRecord[] = [];
  readonly facts: SourceFact[] = [];
  readonly conflicts: Array<{ commercialRefId: string; fieldName: string; status: 'open' }> =
    [];
  readonly bindings: BindingRecord[] = [];
  readonly pharmacyProducts = new Map<string, PharmacyProductRecord>();
  private seq = 0;

  private nextId(prefix: string): string {
    this.seq += 1;
    return `${prefix}-${this.seq}`;
  }

  register(actor: Actor, input: RegisterCommercialInput): CommercialRefRecord {
    assertPlatformWrite(actor);
    const cn = input.cn.trim();
    if (!cn) throw new Error('cn_required');

    const existingId = this.identifiers.find(
      (identifier) => identifier.scheme === 'cn' && identifier.value === cn
    )?.commercialRefId;
    if (existingId) {
      const existing = this.refs.get(existingId);
      if (!existing) throw new Error('identifier_without_ref');
      return existing;
    }

    const barcode = acceptBarcode(input.ean);
    const nregistro = input.nregistro?.trim() || null;
    let regulatoryClass: RegulatoryClass;
    if (nregistro) {
      regulatoryClass = classFromReceta(input.receta);
    } else if (input.receta === true || input.receta === false) {
      regulatoryClass = classFromReceta(input.receta);
    } else {
      regulatoryClass = classifyWithoutCimaMatch({
        explicitParapharmacy: input.explicitParapharmacy === true,
      });
    }

    if (nregistro && regulatoryClass === 'PARAPHARMACY') {
      throw new Error('medicine_cannot_be_parapharmacy');
    }

    let medicineId: string | null = null;
    if (nregistro) {
      const found = [...this.medicines.values()].find(
        (medicine) => medicine.nregistro === nregistro
      );
      if (found) {
        medicineId = found.id;
      } else {
        medicineId = this.nextId('med');
        this.medicines.set(medicineId, {
          id: medicineId,
          nregistro,
          activeIngredients: input.activeIngredients ?? null,
          dose: input.dose ?? null,
          pharmaceuticalForm: input.pharmaceuticalForm ?? null,
          atcCode: input.atcCode ?? null,
          prescriptionConditions: input.prescriptionConditions ?? null,
          authorizationStatus: 'unknown',
          commercializationStatus: input.commercializationStatus ?? 'unknown',
        });
        this.identifiers.push({
          id: this.nextId('id'),
          commercialRefId: null,
          medicineId,
          scheme: 'aemps_nregistro',
          value: nregistro,
          issuer: null,
          source: input.source,
        });
      }
    }

    const refId = this.nextId('ref');
    const ref: CommercialRefRecord = {
      id: refId,
      medicineId,
      genericTypeId: input.genericTypeId ?? null,
      displayName: input.displayName.trim(),
      brand: input.brand ?? null,
      laboratoryName: input.laboratoryName ?? null,
      formatLabel: input.formatLabel ?? null,
      familyLabel: input.familyLabel ?? null,
      subfamilyLabel: input.subfamilyLabel ?? null,
      regulatoryClass,
      validationStatus: 'pending',
      publicationStatus: 'internal',
      commercializationStatus: input.commercializationStatus ?? 'unknown',
      legalPublicationGrant: false,
      classSource: input.source,
    };
    this.refs.set(refId, ref);
    this.addIdentifier(refId, null, 'cn', cn, null, input.source);
    if (barcode) {
      this.addIdentifier(refId, null, 'ean', barcode, null, input.source);
    }
    if (input.manufacturerRef) {
      this.addIdentifier(
        refId,
        null,
        'manufacturer_ref',
        input.manufacturerRef,
        input.issuer ?? null,
        input.source
      );
    }
    if (input.distributorRef) {
      this.addIdentifier(
        refId,
        null,
        'distributor_ref',
        input.distributorRef,
        input.issuer ?? null,
        input.source
      );
    }
    if (input.pmsRef) {
      this.addIdentifier(
        refId,
        null,
        'pms_ref',
        input.pmsRef,
        input.issuer ?? null,
        input.source
      );
    }
    this.facts.push({
      commercialRefId: refId,
      medicineId,
      source: input.source,
      fieldName: 'regulatory_class',
      value: regulatoryClass,
      observedAt: input.observedAt ?? '2026-11-25T00:00:00.000Z',
    });
    return ref;
  }

  /**
   * Una observación posterior puede abrir conflicto.
   * CIMA gana la clase regulatoria frente a una fuente de menor prioridad.
   */
  observeClass(
    actor: Actor,
    refId: string,
    observation: { class: RegulatoryClass; source: SourceCode; observedAt: string }
  ): CommercialRefRecord {
    assertPlatformWrite(actor);
    const ref = this.requireRef(refId);
    if (!ref.classSource) throw new Error('missing_class_source');
    const winner = regulatoryWinner({
      current: { class: ref.regulatoryClass, source: ref.classSource },
      incoming: observation,
    });
    this.facts.push({
      commercialRefId: refId,
      medicineId: ref.medicineId,
      source: observation.source,
      fieldName: 'regulatory_class',
      value: observation.class,
      observedAt: observation.observedAt,
    });
    if (winner.conflict) {
      this.conflicts.push({
        commercialRefId: refId,
        fieldName: 'regulatory_class',
        status: 'open',
      });
      ref.validationStatus = 'conflict';
    }
    if (winner.class !== ref.regulatoryClass) {
      if (ref.medicineId && winner.class === 'PARAPHARMACY') {
        throw new Error('medicine_cannot_be_parapharmacy');
      }
      ref.regulatoryClass = winner.class;
      ref.classSource = observation.source;
    }
    return ref;
  }

  bindToPharmacy(
    actor: Actor,
    input: {
      pharmacyId: string;
      commercialRefId: string;
      pharmacyProductId: string;
    }
  ): BindingRecord {
    const allowed =
      (actor.kind === 'platform' && actor.canWrite) ||
      (actor.kind === 'pharmacy' &&
        actor.pharmacyId === input.pharmacyId &&
        actor.permissions.includes('catalog.manage'));
    if (!allowed) throw new Error('catalog_binding_forbidden');

    this.requireRef(input.commercialRefId);
    const product = this.pharmacyProducts.get(input.pharmacyProductId);
    if (!product || product.pharmacyId !== input.pharmacyId) {
      throw new Error('pharmacy_product_mismatch');
    }
    const existing = this.bindings.find(
      (binding) =>
        binding.pharmacyId === input.pharmacyId &&
        binding.commercialRefId === input.commercialRefId
    );
    if (existing) return existing;

    product.commercialRefId = input.commercialRefId;
    const binding: BindingRecord = {
      pharmacyId: input.pharmacyId,
      commercialRefId: input.commercialRefId,
      pharmacyProductId: input.pharmacyProductId,
      internalRef: null,
      customerVisible: false,
    };
    this.bindings.push(binding);
    return binding;
  }

  tryExposeToCustomers(actor: Actor, pharmacyId: string, commercialRefId: string): void {
    const ref = this.requireRef(commercialRefId);
    if (
      actor.kind === 'pharmacy' &&
      (actor.pharmacyId !== pharmacyId || !actor.permissions.includes('catalog.manage'))
    ) {
      throw new Error('catalog_binding_forbidden');
    }
    assertCustomerVisibleAllowed(ref);
  }

  tryPublish(refId: string): void {
    const ref = this.requireRef(refId);
    assertPublicationAttempt({
      regulatoryClass: ref.regulatoryClass,
      publicationStatus: 'internal',
      legalPublicationGrant: false,
      medicineId: ref.medicineId,
    });
  }

  readRef(actor: Actor, refId: string): CommercialRefRecord | null {
    if (!canReadRef(actor, refId, this.bindings)) return null;
    return this.refs.get(refId) ?? null;
  }

  readProduct(actor: Actor, productId: string): PharmacyProductRecord | null {
    const product = this.pharmacyProducts.get(productId);
    if (!product) return null;
    if (actor.kind === 'platform' && actor.canRead) return product;
    if (actor.kind === 'pharmacy' && actor.pharmacyId === product.pharmacyId) {
      return product;
    }
    return null;
  }

  addPharmacyProduct(product: PharmacyProductRecord): void {
    this.pharmacyProducts.set(product.id, product);
  }

  private requireRef(id: string): CommercialRefRecord {
    const ref = this.refs.get(id);
    if (!ref) throw new Error('commercial_ref_not_found');
    return ref;
  }

  private addIdentifier(
    commercialRefId: string | null,
    medicineId: string | null,
    scheme: string,
    value: string,
    issuer: string | null,
    source: SourceCode
  ): void {
    const duplicate = this.identifiers.some((identifier) => {
      if (scheme === 'cn') {
        return identifier.scheme === 'cn' && identifier.value === value;
      }
      if (scheme === 'ean' || scheme === 'gtin') {
        return (
          (identifier.scheme === 'ean' || identifier.scheme === 'gtin') &&
          identifier.value === value
        );
      }
      if (scheme === 'aemps_nregistro') {
        return identifier.scheme === scheme && identifier.value === value;
      }
      return (
        identifier.scheme === scheme &&
        identifier.value === value &&
        identifier.issuer === issuer
      );
    });
    if (duplicate) throw new Error('duplicate_identifier');
    sourceByCode(source);
    this.identifiers.push({
      id: this.nextId('id'),
      commercialRefId,
      medicineId,
      scheme,
      value,
      issuer,
      source,
    });
  }
}
