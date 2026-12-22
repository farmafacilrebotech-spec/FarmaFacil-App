import type { SearchableProduct } from '../match.ts';

/** Catálogo ficticio. No contiene inventario real de ninguna farmacia. */
export const FICTITIOUS_CATALOG: SearchableProduct[] = [
  { id: 'f1', name: 'Champu Dercos Vichy 200 ml', brand: 'Vichy', category: 'Cabello', subcategory: 'Champú' },
  { id: 'f2', name: 'Champu Anticaspa Vichy 200 ml', brand: 'Vichy', category: 'Cabello' },
  { id: 'f3', name: 'Champu Klorane Avena 400 ml', brand: 'Klorane', category: 'Cabello' },
  { id: 'f4', name: 'PROFILACTICO FINO 12 U', brand: 'Marca Demo', category: 'Sexualidad y salud íntima' },
  { id: 'f5', name: 'Preservativo Sensitive 3 U', brand: 'Marca Demo', category: 'Sexualidad y salud íntima' },
  { id: 'f6', name: 'Esmalte de uñas rojo', brand: 'Marca Demo', category: 'Maquillaje', subcategory: 'Uñas' },
  { id: 'f7', name: 'Pintalabios mate nude', brand: 'Marca Demo', category: 'Maquillaje' },
  { id: 'f8', name: 'Máscara de pestañas negra', brand: 'Marca Demo', category: 'Maquillaje' },
  { id: 'f9', name: 'Crema hidratante facial', brand: 'Avene', category: 'Cuidado facial' },
  { id: 'f10', name: 'Crema corporal hidratante', brand: 'Vichy', category: 'Cuidado corporal' },
  { id: 'f11', name: 'Gel de baño dermoprotector', brand: 'Marca Demo', category: 'Higiene personal' },
  { id: 'f12', name: 'Pomada reparadora', brand: 'Marca Demo', category: 'Botiquín' },
  { id: 'f13', name: 'Dentifrico familiar 75 ml', brand: 'Marca Demo', category: 'Salud bucodental' },
  { id: 'f14', name: 'Colutorio menta', brand: 'Marca Demo', category: 'Salud bucodental' },
  { id: 'f15', name: 'Solucion unica lentillas 360 ml', brand: 'Marca Demo', category: 'Óptica' },
  { id: 'f16', name: 'Liquido lentillas viaje', brand: 'Marca Demo', category: 'Óptica' },
  { id: 'f17', name: 'Anticelulitico reafirmante', brand: 'Marca Demo', category: 'Cuidado corporal' },
  { id: 'f18', name: 'Crema Avène Tolerance', brand: 'Avene', category: 'Cuidado facial' },
  { id: 'f19', name: 'Agua micelar 400 ml', brand: 'Bioderma', category: 'Cuidado facial' },
  { id: 'f20', name: 'Protector solar SPF50', brand: 'ISDIN', category: 'Protección solar', nationalCode: '123456', ean: '8470001234567', sku: 'SOL-50' },
];
