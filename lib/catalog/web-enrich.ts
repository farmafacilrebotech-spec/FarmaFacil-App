import { withSuperAdmin } from './isolated-db.ts';

const OFFICIAL_HOSTS: Record<string, string> = {
  isdin: 'www.isdin.com',
  bayer: 'www.bayer.com',
  dermmia: 'www.dermmia.com',
};

export type WebCandidate = {
  sourceRank: 'maestro' | 'laboratory_doc' | 'manufacturer' | 'authorized_distributor' | 'public_review';
  sourceUrl: string;
  sourceHost: string | null;
  candidateKind: 'description' | 'image' | 'identifier' | 'classification' | 'synonym';
  proposedValue: string | null;
  rightsStatus: 'unreviewed' | 'authorized';
  confidence: number;
  notes: string;
};

export async function enrichReferenceFromSources(profileId: string, refId: string) {
  return withSuperAdmin(profileId, async (client) => {
    const ref = await client.query<{
      id: string;
      display_name: string;
      brand: string | null;
      description: string | null;
      image_reuse_rights: string;
      cn: string | null;
      ean: string | null;
    }>(
      `select r.id::text, r.display_name, r.brand, r.description, r.image_reuse_rights,
              cn.value as cn, ean.value as ean
       from public.ff_catalog_commercial_refs r
       left join public.ff_catalog_identifiers cn on cn.commercial_ref_id = r.id and cn.scheme = 'cn'
       left join public.ff_catalog_identifiers ean on ean.commercial_ref_id = r.id and ean.scheme = any (array['ean','gtin'])
       where r.id = $1::uuid`,
      [refId]
    );
    const current = ref.rows[0];
    if (!current) throw new Error('Referencia no encontrada.');

    const candidates: WebCandidate[] = [];
    if (current.description) {
      candidates.push({
        sourceRank: 'maestro',
        sourceUrl: `maestro://${current.id}`,
        sourceHost: null,
        candidateKind: 'description',
        proposedValue: current.description,
        rightsStatus: 'authorized',
        confidence: 0.99,
        notes: 'Descripción ya presente en el Maestro. No se sobrescribe.',
      });
    }

    const docs = await client.query<{ proposed_value: string; source_locator: string }>(
      `select proposed_value, source_locator
       from public.ff_catalog_doc_fields
       where field_name in ('descriptionFull', 'descriptionShort')
         and coalesce(proposed_value, '') <> ''
         and (
           proposed_value ilike $1
           or original_value ilike $1
         )
       limit 5`,
      [`%${current.display_name.slice(0, 40)}%`]
    );
    for (const doc of docs.rows) {
      candidates.push({
        sourceRank: 'laboratory_doc',
        sourceUrl: `doc://${doc.source_locator}`,
        sourceHost: null,
        candidateKind: 'description',
        proposedValue: doc.proposed_value,
        rightsStatus: 'unreviewed',
        confidence: 0.8,
        notes: 'Texto procedente de documentación aportada. Pendiente de revisión.',
      });
    }

    const query = [current.cn, current.ean, current.brand, current.display_name].filter(Boolean).join(' ');
    const official = await fetchOfficialCandidate(current.brand, query);
    if (official) candidates.push(official);

    for (const candidate of candidates) {
      await client.query(
        `insert into public.ff_catalog_web_candidates (
           commercial_ref_id, query_text, source_rank, source_url, source_host,
           rights_status, candidate_kind, proposed_value, confidence, review_status, notes
         ) values ($1::uuid, $2, $3, $4, $5, $6, $7, $8, $9, 'pending', $10)`,
        [
          refId,
          query,
          candidate.sourceRank,
          candidate.sourceUrl,
          candidate.sourceHost,
          candidate.rightsStatus,
          candidate.candidateKind,
          candidate.proposedValue,
          candidate.confidence,
          candidate.notes,
        ]
      );
    }

    return { query, candidates: candidates.length, publishedImages: 0 };
  });
}

async function fetchOfficialCandidate(brand: string | null, query: string): Promise<WebCandidate | null> {
  const host = brand ? OFFICIAL_HOSTS[brand.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()] : null;
  if (!host) {
    return {
      sourceRank: 'public_review',
      sourceUrl: `https://duckduckgo.com/?q=${encodeURIComponent(query)}`,
      sourceHost: 'duckduckgo.com',
      candidateKind: 'description',
      proposedValue: null,
      rightsStatus: 'unreviewed',
      confidence: 0.2,
      notes: 'Fuente pública registrada como candidata de revisión. No se publica imagen ni texto automáticamente.',
    };
  }
  const url = `https://${host}/search?q=${encodeURIComponent(query)}`;
  try {
    const response = await fetch(url, {
      method: 'GET',
      redirect: 'follow',
      headers: { Accept: 'text/html', 'User-Agent': 'FarmaFacil-Maestro/1.0 (revision interna)' },
      signal: AbortSignal.timeout(8000),
    });
    const html = await response.text();
    const title = html.match(/<title>([^<]{4,180})<\/title>/i)?.[1]?.trim() ?? null;
    return {
      sourceRank: 'manufacturer',
      sourceUrl: url,
      sourceHost: host,
      candidateKind: 'description',
      proposedValue: title,
      rightsStatus: 'unreviewed',
      confidence: title ? 0.55 : 0.3,
      notes: 'Consulta a la web oficial del fabricante. El texto y las imágenes quedan pendientes de autorización de reutilización.',
    };
  } catch {
    return {
      sourceRank: 'manufacturer',
      sourceUrl: url,
      sourceHost: host,
      candidateKind: 'description',
      proposedValue: null,
      rightsStatus: 'unreviewed',
      confidence: 0.2,
      notes: 'No se ha podido consultar la web oficial. Queda como candidata de revisión.',
    };
  }
}
