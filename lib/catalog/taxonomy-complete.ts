/**
 * Propuesta completa de taxonomía para las 26 categorías oficiales.
 * No crea nodos en base de datos. Pendiente de revisión de SuperAdmin.
 *
 * Distinción:
 * - Categoría: familia comercial oficial.
 * - Subcategoría: agrupación de productos de la misma naturaleza.
 * - Tipo de producto: forma concreta publicable.
 * - Necesidad: motivo de búsqueda o consejo; no sustituye a la categoría.
 * - Atributo: dato opcional e independiente (zona, público, formato, SPF…).
 */

import { MASTER_TAXONOMY, foldTaxonomy } from './master-taxonomy.ts';
import { listCommercialCategories } from './taxonomy.ts';
import { TAXONOMY_ATTRIBUTES } from './taxonomy-proposal.ts';

export type CompleteNodeStatus = 'actual' | 'propuesto';

/** Estado de cada fila, calculado contra los 100 tipos del Maestro. */
export type CompleteRowStatus = 'Actual' | 'Actual, con cambio de sitio propuesto' | 'Propuesto';

export type CompleteProductType = {
  name: string;
  status: CompleteNodeStatus;
  definition: string;
  examples: string[];
  aliases: string[];
};

export type CompleteSubcategory = {
  name: string;
  status: CompleteNodeStatus;
  definition: string;
  aliases: string[];
  overlaps: string[];
  types: CompleteProductType[];
};

export type CompleteCategory = {
  slug: string;
  name: string;
  status: 'actual';
  aliases: string[];
  notes: string;
  subcategories: CompleteSubcategory[];
};

export type TaxonomyNeed = {
  id: string;
  name: string;
  kind: 'necesidad';
  definition: string;
  relatedCategories: string[];
  notACategory: true;
};

export type CompleteTaxonomyRow = {
  id: string;
  category: string;
  subcategory: string;
  productType: string;
  definition: string;
  examples: string;
  aliases: string;
  status: CompleteRowStatus;
  overlaps: string;
  currentLocation: string;
};

function t(
  name: string,
  status: CompleteNodeStatus,
  definition: string,
  examples: string[],
  aliases: string[] = []
): CompleteProductType {
  return { name, status, definition, examples, aliases };
}

function s(
  name: string,
  status: CompleteNodeStatus,
  definition: string,
  types: CompleteProductType[],
  aliases: string[] = [],
  overlaps: string[] = []
): CompleteSubcategory {
  return { name, status, definition, aliases, overlaps, types };
}

export const TAXONOMY_NEEDS: readonly TaxonomyNeed[] = [
  { id: 'hidratacion', name: 'Hidratación', kind: 'necesidad', definition: 'Necesidad de aportar o retener agua en piel, mucosas o cabello.', relatedCategories: ['Dermocosmética', 'Higiene personal', 'Cuidado de los pies'], notACategory: true },
  { id: 'antiedad', name: 'Antiedad', kind: 'necesidad', definition: 'Necesidad de cuidar los signos visibles de la edad. No es una categoría propia.', relatedCategories: ['Dermocosmética', 'Vitaminas y complementos'], notACategory: true },
  { id: 'piel_grasa', name: 'Piel grasa y tendencia acneica', kind: 'necesidad', definition: 'Necesidad de regular sebo e impurezas. Se cubre con tipos de limpieza, hidratación o tratamiento.', relatedCategories: ['Dermocosmética'], notACategory: true },
  { id: 'piel_sensible', name: 'Piel sensible', kind: 'necesidad', definition: 'Necesidad de tolerancia cutánea. Es un atributo de público o tipo de piel, no una categoría.', relatedCategories: ['Dermocosmética', 'Higiene personal', 'Bebé e infantil'], notACategory: true },
  { id: 'exfoliacion', name: 'Exfoliación', kind: 'necesidad', definition: 'Necesidad de renovar la capa córnea. Puede resolverse con un tipo de producto o una subcategoría de exfoliación.', relatedCategories: ['Dermocosmética', 'Higiene personal'], notACategory: true },
  { id: 'reparacion', name: 'Cuidado reparador', kind: 'necesidad', definition: 'Necesidad de recuperar la barrera cutánea tras agresión, sequedad o procedimiento.', relatedCategories: ['Dermocosmética', 'Botiquín y primeros auxilios'], notACategory: true },
  { id: 'fotoproteccion', name: 'Fotoprotección', kind: 'necesidad', definition: 'Necesidad de protegerse del sol. La categoría comercial es Protección solar.', relatedCategories: ['Protección solar', 'Vitaminas y complementos'], notACategory: true },
  { id: 'caida_cabello', name: 'Caída del cabello', kind: 'necesidad', definition: 'Necesidad capilar. El producto puede ser tópico o complemento oral.', relatedCategories: ['Cuidado capilar', 'Vitaminas y complementos'], notACategory: true },
  { id: 'descanso', name: 'Descanso', kind: 'necesidad', definition: 'Necesidad de sueño o relajación. No crea una categoría nueva.', relatedCategories: ['Descanso y bienestar', 'Vitaminas y complementos', 'Herboristería y fitoterapia'], notACategory: true },
  { id: 'digestion', name: 'Digestión', kind: 'necesidad', definition: 'Necesidad digestiva. Distinguir medicamento, complemento y producto de parafarmacia.', relatedCategories: ['Salud digestiva', 'Vitaminas y complementos'], notACategory: true },
];

export const COMPLETE_TAXONOMY: readonly CompleteCategory[] = [
  {
    slug: 'dermocosmetica',
    name: 'Dermocosmética',
    status: 'actual',
    aliases: ['Cuidado facial', 'Dermocosmética facial y corporal'],
    notes: 'Cubre cuidado facial y corporal cosmético. Hidratación, antiedad, piel grasa y piel sensible son necesidades o atributos, no categorías nuevas.',
    subcategories: [
      s('Limpieza facial', 'actual', 'Productos para retirar suciedad, sebo y maquillaje del rostro.', [
        t('Agua micelar', 'actual', 'Solución micelar para limpiar rostro, ojos y labios.', ['Agua micelar 500 ml'], ['solución micelar']),
        t('Desmaquillante de ojos', 'actual', 'Desmaquillante específico de la zona ocular.', ['Desmaquillante bifásico de ojos']),
        t('Aceite o bálsamo limpiador facial', 'actual', 'Limpiador oleoso que se emulsiona con agua.', ['Bálsamo limpiador']),
        t('Limpiador facial suave para piel normal o seca', 'actual', 'Gel, leche o espuma de limpieza suave.', ['Gel limpiador facial']),
        t('Limpiador facial para piel mixta o grasa', 'actual', 'Limpiador orientado a exceso de sebo.', ['Gel limpiador purificante']),
        t('Tónico facial', 'actual', 'Loción o discos para completar la limpieza.', ['Tónico', 'discos impregnados']),
        t('Leche limpiadora facial', 'propuesto', 'Emulsión limpiadora sin jabón.', ['Leche desmaquillante']),
      ], ['Higiene facial', 'Desmaquillantes']),
      s('Hidratación facial', 'actual', 'Hidratantes de uso facial. La textura y el tipo de piel son atributos.', [
        t('Hidratante facial de textura ligera', 'actual', 'Emulsión, gel-crema o fluido facial.', ['Crema de día ligera']),
        t('Hidratante facial de textura rica', 'actual', 'Crema nutritiva o de noche.', ['Crema de noche']),
        t('Hidratante facial para piel mixta o grasa', 'actual', 'Hidratante oil-free o seborregulador.', ['Emulsión seborreguladora']),
        t('Hidratante facial para piel sensible', 'actual', 'Hidratante de alta tolerancia.', ['Crema calmante facial']),
        t('Mascarilla hidratante facial', 'propuesto', 'Mascarilla de hidratación puntual.', ['Mascarilla de tejido hidratante']),
      ], ['Hidratación'], ['La necesidad Hidratación no debe crear otra categoría.']),
      s('Cuidado cosmético específico', 'actual', 'Tratamientos faciales que no son limpieza ni hidratación genérica.', [
        t('Sérum facial hidratante', 'actual', 'Concentrado hidratante.', ['Sérum de ácido hialurónico']),
        t('Sérum facial con vitamina C', 'actual', 'Sérum antioxidante con vitamina C documentada.', ['Sérum vitamina C']),
        t('Contorno de ojos', 'actual', 'Cuidado específico del contorno ocular.', ['Crema de ojos']),
        t('Bálsamo labial sin protección solar', 'actual', 'Cuidado labial sin SPF.', ['Stick labial']),
        t('Tratamiento antimanchas', 'propuesto', 'Cuidado cosmético para unificar el tono.', ['Sérum antimanchas']),
        t('Cuidado de labios y nariz', 'propuesto', 'Reparador labial o nasal no solar.', ['Bálsamo reparador labial']),
      ]),
      s('Cuidado antiedad', 'propuesto', 'Tratamientos cosméticos orientados a los signos de la edad.', [
        t('Crema antiedad', 'propuesto', 'Crema facial antiedad.', ['Crema con retinal o péptidos']),
        t('Sérum antiedad', 'propuesto', 'Sérum antiedad.', ['Sérum de retinol cosmético']),
        t('Contorno de ojos antiedad', 'propuesto', 'Contorno orientado a arrugas o bolsas.', ['Contorno antiedad']),
      ], ['Antiaging'], ['No crear la categoría Antiedad.']),
      s('Piel grasa y tendencia acneica', 'propuesto', 'Tratamientos cosméticos específicos para sebo e imperfecciones. No sustituye a limpieza o hidratación.', [
        t('Gel o crema para imperfecciones', 'propuesto', 'Tratamiento localizado de imperfecciones.', ['Gel anti-imperfecciones']),
        t('Hidratante seborregulador', 'propuesto', 'Cuidado diario para piel grasa.', ['Emulsión seboregulating']),
        t('Tratamiento de granitos', 'propuesto', 'Cuidado puntual no medicamentoso.', ['Stick secante cosmético']),
      ], ['Piel acneica'], ['Si el producto es un medicamento, la clase regulatoria la fija CIMA, no esta subcategoría.']),
      s('Piel sensible', 'propuesto', 'Cuidados de alta tolerancia cuando el producto no encaja mejor en limpieza o hidratación.', [
        t('Cuidado calmante facial', 'propuesto', 'Producto calmante para piel reactiva.', ['Crema calmante']),
        t('Agua termal facial', 'propuesto', 'Agua termal de uso facial.', ['Bruma de agua termal']),
      ], [], ['Piel sensible es también un atributo. No crear categoría.']),
      s('Exfoliación facial', 'propuesto', 'Exfoliantes mecánicos o químicos de uso facial.', [
        t('Exfoliante facial suave', 'actual', 'Exfoliante suave de uso facial.', ['Exfoliante facial en crema'], ['Exfoliante facial', 'Scrub facial']),
        t('Gel exfoliante', 'propuesto', 'Exfoliante de textura gel.', ['Gel exfoliante facial']),
        t('Peeling cosmético domiciliario', 'propuesto', 'Peeling cosmético de uso en casa, no procedimiento sanitario.', ['Peeling enzimático']),
      ], ['Exfoliación']),
      s('Cuidado reparador y post-procedimiento', 'propuesto', 'Reparación de barrera y cuidados posteriores a un procedimiento, según documentación.', [
        t('Gel post-láser', 'propuesto', 'Cuidado documentado tras láser.', ['Gel post láser']),
        t('Cuidado post-peeling', 'propuesto', 'Cuidado documentado tras peeling.', ['Crema post-peeling']),
        t('Crema reparadora de barrera', 'propuesto', 'Reparador de barrera cutánea.', ['Cicaplast cosmético', 'crema barrera']),
      ], ['Cuidado post-procedimiento', 'Cuidado reparador']),
      s('Dermocosmética corporal', 'propuesto', 'Tratamientos cosméticos corporales que no son higiene diaria.', [
        t('Tratamiento corporal reafirmante', 'propuesto', 'Cuidado corporal reafirmante.', ['Crema reafirmante']),
        t('Tratamiento corporal antiestrías', 'propuesto', 'Cuidado de estrías.', ['Aceite antiestrías']),
        t('Exfoliante corporal', 'propuesto', 'Exfoliante de cuerpo.', ['Scrub corporal']),
        t('Cuidado corporal con ácidos', 'propuesto', 'Hidratante corporal con ácidos documentados.', ['Leche corporal con glicólico']),
      ], [], ['La hidratación corporal diaria permanece en Higiene personal.']),
    ],
  },
  {
    slug: 'higiene_personal',
    name: 'Higiene personal',
    status: 'actual',
    aliases: ['Cuidado corporal e higiene'],
    notes: 'Higiene diaria. Manos permanece aquí; el cuidado específico de pies tiene categoría propia.',
    subcategories: [
      s('Baño y ducha', 'actual', 'Limpieza corporal diaria.', [
        t('Gel de ducha de uso diario', 'actual', 'Gel de baño o ducha.', ['Gel de ducha']),
        t('Aceite de baño o ducha', 'actual', 'Aceite limpiador corporal.', ['Aceite de ducha']),
        t('Limpiador corporal sin jabón', 'actual', 'Syndet o limpiador suave.', ['Pastilla syndet']),
        t('Gel de ducha para piel sensible', 'propuesto', 'Gel corporal de alta tolerancia.', ['Gel ducha piel sensible']),
      ]),
      s('Desodorantes', 'actual', 'Control del olor corporal.', [
        t('Desodorante en roll-on', 'actual', 'Desodorante roll-on.', ['Roll-on']),
        t('Desodorante en spray', 'actual', 'Desodorante en aerosol o spray.', ['Spray desodorante']),
        t('Desodorante en crema o stick', 'propuesto', 'Formatos no roll-on ni spray.', ['Stick desodorante']),
      ]),
      s('Hidratación corporal', 'actual', 'Hidratación diaria de cuerpo.', [
        t('Crema corporal', 'actual', 'Crema hidratante corporal.', ['Crema de cuerpo']),
        t('Loción corporal', 'actual', 'Leche o loción corporal.', ['Leche corporal']),
        t('Bálsamo corporal', 'actual', 'Bálsamo nutritivo corporal.', ['Bálsamo corporal']),
        t('Aceite corporal', 'propuesto', 'Aceite hidratante de cuerpo.', ['Aceite corporal']),
      ]),
      s('Higiene íntima', 'actual', 'Higiene íntima de uso externo.', [
        t('Producto de higiene íntima de uso externo', 'actual', 'Gel o jabón íntimo externo.', ['Gel íntimo']),
        t('Toallitas de higiene íntima', 'actual', 'Toallitas íntimas.', ['Toallitas íntimas']),
      ], [], ['No crear categoría Salud íntima. Sexualidad permanece en su categoría.']),
      s('Higiene complementaria', 'actual', 'Higiene de manos y toallitas de uso general.', [
        t('Jabón de manos', 'actual', 'Jabón o gel de manos.', ['Jabón de manos']),
        t('Toallitas húmedas de uso general', 'actual', 'Toallitas no íntimas ni infantiles.', ['Toallitas de manos']),
      ]),
      s('Manos y pies', 'actual', 'Cuidado cotidiano de manos. El cuidado podológico específico va a Cuidado de los pies.', [
        t('Crema de manos', 'actual', 'Crema de manos.', ['Crema de manos']),
        t('Crema para pies', 'actual', 'Crema cotidiana de pies.', ['Crema de pies']),
      ], ['Cuidado de manos y pies'], ['No crear categoría Manos y pies.']),
      s('Afeitado', 'actual', 'Cuidado del afeitado.', [
        t('Producto cosmético para el cuidado después del afeitado', 'actual', 'After-shave cosmético.', ['Bálsamo after-shave']),
        t('Espuma o gel de afeitar', 'propuesto', 'Preparación del afeitado.', ['Espuma de afeitar']),
        t('Cuchillas y maquinillas', 'propuesto', 'Útiles de afeitado no eléctricos sanitarios.', ['Maquinilla desechable']),
      ]),
      s('Higiene facial diaria', 'propuesto', 'Higiene facial de uso diario cuando no es un tratamiento dermocosmético.', [
        t('Pastilla o syndet facial', 'propuesto', 'Limpiador sólido facial.', ['Syndet facial']),
      ], [], ['Si hay finalidad dermocosmética documentada, clasificar en Dermocosmética / Limpieza facial.']),
    ],
  },
  {
    slug: 'salud_bucodental',
    name: 'Salud bucodental',
    status: 'actual',
    aliases: ['Higiene bucodental'],
    notes: 'Conservar Salud bucodental. Higiene bucodental es alias.',
    subcategories: [
      s('Pastas dentales', 'actual', 'Dentífricos.', [
        t('Pasta dental de uso diario', 'actual', 'Dentífrico adulto de uso diario.', ['Pasta dental']),
        t('Pasta dental infantil', 'actual', 'Dentífrico infantil.', ['Pasta infantil']),
        t('Pasta dental para dientes sensibles', 'actual', 'Dentífrico para sensibilidad.', ['Pasta dientes sensibles']),
        t('Pasta dental blanqueante cosmética', 'propuesto', 'Dentífrico cosmético blanqueante.', ['Pasta blanqueante']),
      ]),
      s('Cepillos dentales', 'actual', 'Cepillos y recambios.', [
        t('Cepillo dental manual para adulto', 'actual', 'Cepillo manual adulto.', ['Cepillo adulto']),
        t('Cepillo dental manual infantil', 'actual', 'Cepillo manual infantil.', ['Cepillo infantil']),
        t('Recambios para cepillo eléctrico', 'actual', 'Cabezales de recambio.', ['Recambio cepillo eléctrico']),
        t('Cepillo dental eléctrico', 'propuesto', 'Cepillo eléctrico.', ['Cepillo eléctrico']),
      ]),
      s('Limpieza interdental y complementaria', 'actual', 'Complementos de higiene oral.', [
        t('Hilo dental', 'actual', 'Hilo o cinta dental.', ['Seda dental']),
        t('Cepillos interdentales', 'actual', 'Cepillos interproximales.', ['Interdentales']),
        t('Colutorio de uso diario', 'actual', 'Enjuague diario.', ['Colutorio']),
        t('Limpiador lingual', 'actual', 'Limpiador de lengua.', ['Raspador lingual']),
        t('Colutorio para encías', 'propuesto', 'Enjuague orientado a encías, si no es medicamento.', ['Colutorio gingival']),
      ]),
      s('Ortodoncia', 'actual', 'Cuidados e higiene de ortodoncia.', [
        t('Cera para ortodoncia', 'actual', 'Cera protectora.', ['Cera ortodoncia']),
        t('Cepillo de ortodoncia', 'propuesto', 'Cepillo específico de ortodoncia.', ['Cepillo ortodoncia']),
        t('Limpiador de férulas o retenedores', 'propuesto', 'Limpieza de aparatos removibles.', ['Pastillas limpiadoras de férula']),
      ]),
      s('Accesorios', 'actual', 'Accesorios bucodentales.', [
        t('Irrigador bucal', 'actual', 'Irrigador oral.', ['Irrigador']),
      ]),
      s('Prótesis dental', 'propuesto', 'Higiene y fijación de prótesis removibles.', [
        t('Adhesivo para prótesis', 'propuesto', 'Fijador de dentadura.', ['Crema adhesiva dental']),
        t('Limpiador de prótesis', 'propuesto', 'Limpieza de dentadura.', ['Pastillas limpiadoras de prótesis']),
      ]),
      s('Boca seca y sensibilidad', 'propuesto', 'Productos de confort oral no medicamentosos.', [
        t('Gel o spray para boca seca', 'propuesto', 'Hidratante oral.', ['Spray saliva artificial']),
      ], [], ['Si CIMA lo clasifica como medicamento, no tratarlo como parafarmacia publicable.']),
    ],
  },
  {
    slug: 'cuidado_capilar',
    name: 'Cuidado capilar',
    status: 'actual',
    aliases: [],
    notes: 'Champús, acondicionamiento y cuero cabelludo. Los complementos orales van a Vitaminas y complementos.',
    subcategories: [
      s('Champús', 'actual', 'Lavado del cabello.', [
        t('Champú de uso frecuente', 'actual', 'Champú diario.', ['Champú uso frecuente']),
        t('Champú para cabello graso', 'actual', 'Champú para cabello graso o antiseborreico cosmético.', ['Champú cabello graso']),
        t('Champú para cabello seco', 'actual', 'Champú nutritivo.', ['Champú cabello seco']),
        t('Champú para cabello teñido', 'actual', 'Champú para cabello coloreado.', ['Champú cabello teñido']),
        t('Champú anticaspa cosmético', 'propuesto', 'Champú anticaspa no medicamentoso.', ['Champú anticaspa']),
      ], [], ['El champú infantil está en Bebé e infantil / Higiene infantil.']),
      s('Acondicionamiento', 'actual', 'Suavidad, desenredo y nutrición.', [
        t('Acondicionador', 'actual', 'Acondicionador con aclarado.', ['Suavizante']),
        t('Acondicionador sin aclarado', 'actual', 'Leave-in.', ['Acondicionador sin aclarado']),
        t('Mascarilla capilar', 'actual', 'Mascarilla de tratamiento.', ['Mascarilla capilar']),
        t('Sérum o aceite para el cabello', 'actual', 'Sérum o aceite de medios y puntas.', ['Aceite capilar']),
      ]),
      s('Tratamientos del cuero cabelludo', 'propuesto', 'Lociones y tratamientos tópicos del cuero cabelludo.', [
        t('Loción capilar', 'propuesto', 'Loción de cuero cabelludo.', ['Loción anticaída tópica']),
        t('Tratamiento anticaída tópico', 'propuesto', 'Tratamiento tópico de caída.', ['Ampollas anticaída']),
        t('Tratamiento calmante del cuero cabelludo', 'propuesto', 'Cuidado de picor o descamación cosmética.', ['Loción calmante capilar']),
      ]),
      s('Coloración y fijación', 'propuesto', 'Coloración cosmética y fijación.', [
        t('Tinte o coloración temporal', 'propuesto', 'Coloración de uso doméstico.', ['Tinte']),
        t('Laca o espuma fijadora', 'propuesto', 'Fijación del peinado.', ['Laca']),
      ]),
      s('Accesorios', 'actual', 'Útiles capilares.', [
        t('Cepillo o peine para el cabello', 'actual', 'Cepillo o peine.', ['Cepillo capilar']),
        t('Gomas y pinzas', 'propuesto', 'Accesorios de sujeción.', ['Gomas del pelo']),
      ]),
    ],
  },
  {
    slug: 'proteccion_solar',
    name: 'Protección solar',
    status: 'actual',
    aliases: [],
    notes: 'Fotoprotectores tópicos. Los complementos orales de la rutina solar van a Vitaminas y complementos.',
    subcategories: [
      s('Protección facial', 'actual', 'Fotoprotección del rostro.', [
        t('Protector solar facial de uso diario SPF 50+', 'actual', 'Fotoprotector facial diario.', ['Fluido facial SPF 50+']),
        t('Protector solar facial de textura ligera SPF 50+', 'actual', 'Textura ligera facial.', ['Gel-crema facial SPF 50+']),
        t('Protector solar facial con color SPF 50+', 'actual', 'Fotoprotector facial con color.', ['Crema con color SPF 50+']),
      ]),
      s('Protección corporal', 'actual', 'Fotoprotección corporal.', [
        t('Protector solar corporal en crema o loción', 'actual', 'Crema o loción corporal.', ['Leche solar']),
        t('Protector solar corporal en spray', 'actual', 'Spray corporal.', ['Spray solar']),
        t('Protector solar corporal SPF 30', 'actual', 'Fotoprotector corporal SPF 30.', ['Protector SPF 30']),
      ]),
      s('Protección infantil', 'actual', 'Fotoprotección infantil.', [
        t('Protector solar infantil en crema o loción', 'actual', 'Fotoprotector infantil en crema.', ['Leche solar infantil']),
        t('Protector solar infantil en spray', 'actual', 'Spray solar infantil.', ['Spray infantil']),
      ]),
      s('Formatos específicos', 'actual', 'Labios, stick y cuero cabelludo.', [
        t('Bálsamo labial con protección solar', 'actual', 'Stick labial con SPF.', ['Stick labial SPF']),
        t('Protector solar en formato stick', 'actual', 'Stick solar.', ['Stick solar']),
        t('Protector solar para el cuero cabelludo o la raya del pelo', 'actual', 'Fotoprotector de cuero cabelludo.', ['Spray cuero cabelludo']),
      ]),
      s('Después del sol', 'actual', 'Cuidado after sun.', [
        t('Producto hidratante para después del sol', 'actual', 'After sun.', ['Leche after sun']),
      ]),
      s('Autobronceadores', 'propuesto', 'Bronceado cosmético sin SPF como finalidad principal.', [
        t('Autobronceador corporal', 'propuesto', 'Autobronceador.', ['Leche autobronceadora']),
      ], [], ['Si el producto es fotoprotector, clasificar por SPF y zona.']),
    ],
  },
  {
    slug: 'bebe_infantil',
    name: 'Bebé e infantil',
    status: 'actual',
    aliases: ['Bebé y maternidad'],
    notes: 'Cuidado del bebé y del niño. Embarazo, lactancia materna y maternidad van a Embarazo y maternidad.',
    subcategories: [
      s('Higiene infantil', 'actual', 'Higiene diaria del bebé y del niño.', [
        t('Champú infantil', 'actual', 'Champú infantil.', ['Champú bebé']),
        t('Gel de baño infantil', 'actual', 'Gel de baño infantil.', ['Gel baño bebé']),
        t('Toallitas infantiles', 'actual', 'Toallitas de bebé.', ['Toallitas bebé']),
        t('Bastoncillos infantiles', 'actual', 'Bastoncillos de seguridad infantil.', ['Bastoncillos bebé']),
        t('Colonia infantil', 'propuesto', 'Colonia de bebé.', ['Colonia infantil']),
      ]),
      s('Cambio de pañal', 'actual', 'Pañal y cuidado del área del pañal.', [
        t('Pañales', 'actual', 'Pañales infantiles.', ['Pañal']),
        t('Crema para el cambio de pañal', 'actual', 'Pasta o crema de pañal.', ['Pasta al agua']),
        t('Toallitas para el cambio de pañal', 'propuesto', 'Toallitas específicas de cambio.', ['Toallitas cambio']),
      ]),
      s('Cuidado de la piel', 'actual', 'Hidratación y cuidado cutáneo infantil.', [
        t('Crema hidratante infantil', 'actual', 'Hidratante de bebé.', ['Crema hidratante bebé']),
        t('Aceite de masaje infantil', 'propuesto', 'Aceite de masaje.', ['Aceite bebé']),
        t('Cuidado de costra láctea', 'propuesto', 'Cuidado cosmético de costra láctea.', ['Champú costra láctea']),
      ]),
      s('Alimentación infantil', 'actual', 'Útiles de alimentación del lactante. La nutrición infantil en fórmula va a Nutrición y dietética.', [
        t('Biberón', 'actual', 'Biberón.', ['Biberón']),
        t('Tetina de recambio', 'actual', 'Tetina.', ['Tetina']),
        t('Chupete', 'actual', 'Chupete.', ['Chupete']),
        t('Vaso o cubierto infantil', 'propuesto', 'Vajilla de aprendizaje.', ['Vaso aprendizaje']),
      ], [], ['La leche de fórmula es Nutrición infantil, no un accesorio.']),
      s('Seguridad y descanso infantil', 'propuesto', 'Accesorios de seguridad y descanso del bebé.', [
        t('Termómetro de baño o ambiental', 'propuesto', 'Control de temperatura no clínico.', ['Termómetro de baño']),
        t('Aspirador nasal infantil', 'propuesto', 'Higiene nasal del lactante.', ['Aspirador nasal']),
      ]),
    ],
  },
  {
    slug: 'embarazo_maternidad',
    name: 'Embarazo y maternidad',
    status: 'actual',
    aliases: [],
    notes: 'Hoy el Maestro de 100 tipos coloca lactancia y maternidad bajo el alias Bebé y maternidad. Se propone reubicarlas aquí, sin crear categoría nueva.',
    subcategories: [
      s('Lactancia', 'propuesto', 'Cuidado de la lactancia materna.', [
        t('Crema para el cuidado del pecho durante la lactancia', 'propuesto', 'Cuidado del pezón.', ['Crema de pezón']),
        t('Discos absorbentes de lactancia', 'propuesto', 'Discos de lactancia.', ['Discos absorbentes']),
        t('Sacaleches y accesorios', 'propuesto', 'Extracción de leche.', ['Sacaleches']),
        t('Bolsas de conservación de leche', 'propuesto', 'Conservación de leche materna.', ['Bolsas leche materna']),
      ], [], ['En el Maestro actual estos tipos están bajo Bebé y maternidad.']),
      s('Maternidad', 'propuesto', 'Higiene y cuidado del posparto inmediato.', [
        t('Compresas de maternidad', 'propuesto', 'Compresa posparto.', ['Compresa maternal']),
        t('Faja o cinturón posparto', 'propuesto', 'Sujeción posparto no ortopédica compleja.', ['Faja posparto']),
      ]),
      s('Embarazo', 'propuesto', 'Cuidados específicos de la gestación no medicamentosos.', [
        t('Cuidado de estrías en el embarazo', 'propuesto', 'Prevención cosmética de estrías.', ['Aceite antiestrías embarazo']),
        t('Test de embarazo', 'propuesto', 'Producto sanitario de diagnóstico in vitro de uso doméstico.', ['Test de embarazo']),
        t('Almohada o cojín de embarazo', 'propuesto', 'Descanso en la gestación.', ['Cojín de lactancia o embarazo']),
      ], [], ['Los complementos de embarazo se clasifican en Vitaminas y complementos, con atributo de público maternidad.']),
      s('Suelo pélvico', 'propuesto', 'Ejercitadores y cuidado del suelo pélvico.', [
        t('Ejercitador de suelo pélvico', 'propuesto', 'Dispositivo de ejercicio.', ['Bolas chinas', 'suelo pélvico']),
      ]),
    ],
  },
  {
    slug: 'nutricion_dietetica',
    name: 'Nutrición y dietética',
    status: 'actual',
    aliases: ['Nutrición'],
    notes: 'Alimentación específica. Distinguir nutrición infantil, adulta y productos dietéticos. No mezclar con medicamentos.',
    subcategories: [
      s('Nutrición infantil', 'propuesto', 'Fórmulas y alimentación infantil regulada como alimento.', [
        t('Leche de fórmula para lactantes', 'propuesto', 'Fórmula de inicio o continuación.', ['Leche 1', 'leche 2']),
        t('Papilla o cereal infantil', 'propuesto', 'Alimentación complementaria.', ['Papilla']),
        t('Leche de crecimiento', 'propuesto', 'Fórmula de crecimiento.', ['Leche 3']),
      ], [], ['No clasificar como medicamento salvo fuente oficial.']),
      s('Nutrición oral', 'propuesto', 'Nutrición oral completa o suplementaria para adulto.', [
        t('Batido nutricional', 'propuesto', 'Batido hipercalórico o hiperproteico alimenticio.', ['Batido nutricional']),
        t('Espesante alimenticio', 'propuesto', 'Espesante para disfagia de uso alimenticio.', ['Espesante']),
        t('Postre nutricional', 'propuesto', 'Postre hiperproteico.', ['Crema nutricional']),
      ]),
      s('Control de peso', 'propuesto', 'Sustitutivos y productos dietéticos de control de peso.', [
        t('Sustitutivo de comida', 'propuesto', 'Batido o barrita sustitutiva.', ['Batido sustitutivo']),
        t('Barrita dietética', 'propuesto', 'Barrita de control de peso.', ['Barrita']),
      ]),
      s('Nutrición deportiva', 'propuesto', 'Alimentos para deportistas. El material deportivo va a Deporte.', [
        t('Bebida o polvo de recuperación', 'propuesto', 'Recuperación nutricional.', ['Bebida isotónica alimentaria']),
        t('Proteína en polvo', 'propuesto', 'Proteína alimentaria.', ['Proteína whey alimentaria']),
      ], [], ['Solapa con Deporte y recuperación; la nutrición permanece aquí.']),
      s('Alimentación especial', 'propuesto', 'Alimentos para necesidades especiales documentadas.', [
        t('Alimento sin gluten', 'propuesto', 'Producto alimenticio sin gluten.', ['Pasta sin gluten']),
        t('Alimento sin lactosa', 'propuesto', 'Producto alimenticio sin lactosa.', ['Leche sin lactosa']),
      ]),
    ],
  },
  {
    slug: 'vitaminas_complementos',
    name: 'Vitaminas y complementos',
    status: 'actual',
    aliases: ['Vitaminas y complementos alimenticios', 'Complementos alimenticios'],
    notes: 'Complementos alimenticios. La finalidad es un atributo o subcategoría, no una categoría nueva. No inventar finalidad si no está documentada.',
    subcategories: [
      s('Vitaminas', 'propuesto', 'Vitaminas aisladas o complejos.', [
        t('Vitamina D', 'propuesto', 'Complemento de vitamina D.', ['Vitamina D3']),
        t('Complejo vitamínico', 'propuesto', 'Multivitamínico.', ['Complejo B']),
        t('Vitamina C', 'propuesto', 'Complemento de vitamina C.', ['Vitamina C oral']),
      ]),
      s('Minerales', 'propuesto', 'Minerales aislados o combinados.', [
        t('Magnesio', 'propuesto', 'Complemento de magnesio.', ['Magnesio']),
        t('Hierro', 'propuesto', 'Complemento de hierro alimenticio.', ['Hierro']),
        t('Calcio', 'propuesto', 'Complemento de calcio.', ['Calcio']),
      ]),
      s('Complementos para el cabello', 'propuesto', 'Complementos orales con finalidad capilar documentada.', [
        t('Complemento capilar oral', 'propuesto', 'Cápsulas o similar para el cabello.', ['Complemento anticaída oral']),
      ]),
      s('Complementos para la piel', 'propuesto', 'Complementos orales con finalidad cutánea documentada.', [
        t('Complemento nutricional para la piel', 'propuesto', 'Complemento de piel.', ['Colágeno oral documentado para piel']),
      ]),
      s('Complementos de fotoprotección oral', 'propuesto', 'Complementos de la rutina solar. No sustituyen al fotoprotector tópico.', [
        t('Complemento oral de la rutina solar', 'propuesto', 'Cápsulas de fotoprotección oral.', ['Complemento solar oral']),
      ]),
      s('Complementos digestivos', 'propuesto', 'Complementos con finalidad digestiva documentada.', [
        t('Complemento digestivo', 'propuesto', 'Complemento digestivo.', ['Probiótico alimenticio']),
        t('Fibra complementaria', 'propuesto', 'Fibra en complemento.', ['Fibra']),
      ], [], ['Si es medicamento, CIMA manda.']),
      s('Complementos de descanso', 'propuesto', 'Complementos con finalidad de descanso documentada.', [
        t('Complemento para el descanso', 'propuesto', 'Complemento de sueño.', ['Melatonina complemento']),
      ]),
      s('Complementos articulares', 'propuesto', 'Complementos con finalidad articular documentada.', [
        t('Complemento articular', 'propuesto', 'Complemento de articulaciones.', ['Colágeno articular']),
      ]),
      s('Complementos nutricionales', 'propuesto', 'Complementos de uso general cuando no hay finalidad más específica documentada.', [
        t('Complemento alimenticio de uso general', 'propuesto', 'Complemento sin finalidad específica documentada.', ['Complemento general']),
      ], [], ['No asignar una finalidad inventada.']),
      s('Complementos de embarazo y lactancia', 'propuesto', 'Complementos con público gestante o lactante documentado.', [
        t('Complemento de embarazo', 'propuesto', 'Complemento prenatal.', ['Ácido fólico complemento']),
      ]),
    ],
  },
  {
    slug: 'herboristeria_fitoterapia',
    name: 'Herboristería y fitoterapia',
    status: 'actual',
    aliases: [],
    notes: 'Plantas y preparados vegetales de parafarmacia. Un medicamento a base de plantas sigue la clase CIMA.',
    subcategories: [
      s('Plantas a granel e infusiones', 'propuesto', 'Plantas e infusiones.', [
        t('Infusión de una planta', 'propuesto', 'Infusión simple.', ['Manzanilla']),
        t('Mezcla de plantas', 'propuesto', 'Infusión compuesta.', ['Tisana']),
      ]),
      s('Extractos y cápsulas vegetales', 'propuesto', 'Extractos vegetales en complemento o preparado no medicamentoso.', [
        t('Extracto vegetal en cápsulas', 'propuesto', 'Cápsulas de planta.', ['Valeriana cápsulas']),
        t('Extracto líquido vegetal', 'propuesto', 'Extracto fluido.', ['Extracto de própolis']),
      ], [], ['Solapa con Vitaminas y complementos si el producto se declara complemento alimenticio.']),
      s('Aceites esenciales y uso aromático', 'propuesto', 'Aceites esenciales de uso aromático, no medicamentoso.', [
        t('Aceite esencial', 'propuesto', 'Aceite esencial.', ['Aceite esencial de lavanda']),
        t('Difusor o accesorio aromático', 'propuesto', 'Accesorio de difusión.', ['Difusor']),
      ]),
    ],
  },
  {
    slug: 'salud_digestiva',
    name: 'Salud digestiva',
    status: 'actual',
    aliases: [],
    notes: 'Productos de parafarmacia digestiva. Los medicamentos digestivos conservan su ficha CIMA y no se publican por estos circuitos.',
    subcategories: [
      s('Tránsito intestinal', 'propuesto', 'Productos de parafarmacia para el tránsito, no medicamentosos.', [
        t('Fibra de uso digestivo', 'propuesto', 'Fibra.', ['Plantago']),
        t('Solución de rehidratación oral', 'propuesto', 'SRO de parafarmacia si no es medicamento.', ['Suero oral']),
      ]),
      s('Digestión y gases', 'propuesto', 'Confort digestivo no medicamentoso.', [
        t('Producto para gases', 'propuesto', 'Antiflatulento de parafarmacia.', ['Carbón vegetal alimenticio']),
        t('Infusión digestiva', 'propuesto', 'Infusión digestiva.', ['Manzanilla digestiva']),
      ]),
      s('Cuidado anal y hemorroidal no medicamentoso', 'propuesto', 'Higiene y confort de la zona anal.', [
        t('Toallitas o higiene anal', 'propuesto', 'Higiene anal.', ['Toallitas anales']),
      ]),
    ],
  },
  {
    slug: 'descanso_bienestar',
    name: 'Descanso y bienestar',
    status: 'actual',
    aliases: ['Bienestar y cuidado estacional'],
    notes: 'El Maestro actual mezcla aquí higiene menstrual, salud sexual y cuidado estacional. Se propone devolver cada bloque a su categoría oficial.',
    subcategories: [
      s('Sueño y descanso', 'propuesto', 'Productos de descanso no medicamentosos.', [
        t('Tapones para los oídos', 'propuesto', 'Tapones de descanso.', ['Tapones oídos']),
        t('Antifaz de descanso', 'propuesto', 'Antifaz.', ['Antifaz']),
        t('Infusión para el descanso', 'propuesto', 'Infusión relajante.', ['Tila']),
      ]),
      s('Relajación y bienestar', 'propuesto', 'Bienestar general no clínico.', [
        t('Almohada térmica de bienestar', 'propuesto', 'Calor de confort.', ['Saco térmico']),
        t('Producto de aromaterapia de bienestar', 'propuesto', 'Uso aromático de bienestar.', ['Bruma relajante']),
      ]),
      s('Cuidado estacional', 'actual', 'Cuidado estacional hoy mapeado desde el Maestro de 100 tipos.', [
        t('Gel hidroalcohólico para manos', 'actual', 'Gel hidroalcohólico.', ['Hidrogel']),
        t('Producto para el cuidado de la piel tras picaduras', 'actual', 'Cuidado post-picadura.', ['Roll-on picaduras']),
      ], [], ['Los repelentes tienen categoría propia: Repelentes y protección.']),
    ],
  },
  {
    slug: 'sexualidad_salud_intima',
    name: 'Sexualidad y salud íntima',
    status: 'actual',
    aliases: ['Salud íntima', 'Salud sexual'],
    notes: 'Salud sexual y higiene menstrual. La higiene íntima de uso externo permanece en Higiene personal.',
    subcategories: [
      s('Salud sexual', 'actual', 'Preservativos y lubricantes.', [
        t('Preservativos', 'actual', 'Preservativo.', ['Preservativo']),
        t('Lubricante íntimo', 'actual', 'Lubricante.', ['Lubricante']),
        t('Juguete o accesorio de salud sexual', 'propuesto', 'Accesorio de uso sexual no medicamentoso.', ['Anillo']),
      ]),
      s('Higiene menstrual', 'actual', 'Productos menstruales. Hoy aparecen en el Maestro bajo Bienestar.', [
        t('Compresas menstruales', 'actual', 'Compresa.', ['Compresa']),
        t('Tampones', 'actual', 'Tampón.', ['Tampón']),
        t('Salvaslips', 'actual', 'Salvaslip.', ['Salvaslip']),
        t('Copa menstrual', 'actual', 'Copa menstrual.', ['Copa menstrual']),
        t('Braga menstrual', 'propuesto', 'Ropa interior menstrual.', ['Braga menstrual']),
      ], [], ['Reubicar desde el alias Bienestar y cuidado estacional.']),
      s('Anticoncepción no hormonal de barrera', 'propuesto', 'Métodos de barrera distintos del preservativo masculino.', [
        t('Preservativo femenino', 'propuesto', 'Preservativo interno.', ['Preservativo femenino']),
      ], [], ['La anticoncepción hormonal es medicamento y no se publica en estos circuitos.']),
    ],
  },
  {
    slug: 'ortopedia',
    name: 'Ortopedia',
    status: 'actual',
    aliases: [],
    notes: 'Ortesis y ayudas. Distinguir efecto y accesorio SNS cuando proceda, sin borrar la referencia.',
    subcategories: [
      s('Sujeción y soporte', 'propuesto', 'Tobilleras, rodilleras y similares.', [
        t('Tobillera', 'propuesto', 'Tobillera.', ['Tobillera']),
        t('Rodillera', 'propuesto', 'Rodillera.', ['Rodillera']),
        t('Muñequera', 'propuesto', 'Muñequera.', ['Muñequera']),
        t('Muslera', 'propuesto', 'Muslera.', ['Muslera']),
        t('Codera', 'propuesto', 'Codera.', ['Codera']),
      ]),
      s('Bragueros y suspensorios', 'propuesto', 'Contención de hernia inguinal y soporte escrotal.', [
        t('Braguero', 'propuesto', 'Braguero inguinal, derecho, izquierdo o bilateral. El lado es un atributo.', ['Braguero inguinal bilateral']),
        t('Suspensorio', 'propuesto', 'Suspensorio.', ['Suspensorio']),
      ]),
      s('Medias y compresión', 'propuesto', 'Medias de compresión.', [
        t('Media corta de compresión', 'propuesto', 'Media corta.', ['Media corta compresión']),
        t('Media larga de compresión', 'propuesto', 'Media larga.', ['Media larga']),
        t('Panty de compresión', 'propuesto', 'Media entera hasta la cintura, de una o dos piernas.', ['Panty compresión']),
        t('Calcetín elástico terapéutico', 'propuesto', 'Calcetín de compresión.', ['Calcetín de compresión']),
      ]),
      s('Fajas y ortesis de tronco', 'propuesto', 'Fajas y ortesis lumbares.', [
        t('Faja lumbar', 'propuesto', 'Faja lumbar.', ['Faja lumbar']),
        t('Collarín', 'propuesto', 'Collarín.', ['Collarín']),
      ]),
      s('Ayudas para la marcha', 'propuesto', 'Bastones y andadores.', [
        t('Bastón', 'propuesto', 'Bastón.', ['Bastón']),
        t('Muleta', 'propuesto', 'Muleta.', ['Muleta']),
      ]),
      s('Plantillas y confort del pie ortopédico', 'propuesto', 'Plantillas. El cuidado cosmético del pie va a Cuidado de los pies.', [
        t('Plantilla ortopédica', 'propuesto', 'Plantilla.', ['Plantilla']),
        t('Talonera', 'propuesto', 'Talonera.', ['Talonera']),
      ], [], ['Solapa con Cuidado de los pies; la ortesis permanece en Ortopedia.']),
    ],
  },
  {
    slug: 'optica_cuidado_ocular',
    name: 'Óptica y cuidado ocular',
    status: 'actual',
    aliases: ['Óptica'],
    notes: 'Cuidado ocular y lentillas. Los colirios medicamento siguen CIMA.',
    subcategories: [
      s('Cuidado de lentillas', 'propuesto', 'Mantenimiento de lentes de contacto.', [
        t('Solución única para lentillas', 'propuesto', 'Solución única.', ['Solución única']),
        t('Solución salina para lentillas', 'propuesto', 'Salina.', ['Suero lentillas']),
        t('Estuche y accesorios de lentillas', 'propuesto', 'Estuche.', ['Portalentillas']),
      ]),
      s('Higiene y confort ocular', 'propuesto', 'Higiene palpebral y lágrimas de parafarmacia si no son medicamento.', [
        t('Toallitas de higiene palpebral', 'propuesto', 'Higiene de párpados.', ['Toallitas párpados']),
        t('Parche ocular', 'propuesto', 'Parche de oclusión ocular.', ['Parche ocular']),
        t('Lágrima artificial de parafarmacia', 'propuesto', 'Lágrima no medicamentosa si así consta.', ['Lágrima artificial']),
      ], [], ['Si CIMA clasifica el colirio como medicamento, no publicarlo.']),
      s('Gafas y accesorios', 'propuesto', 'Gafas de lectura y accesorios no sanitarios complejos.', [
        t('Gafas de lectura', 'propuesto', 'Gafa premontada.', ['Gafa de cerca']),
        t('Cordón o funda de gafas', 'propuesto', 'Accesorio.', ['Funda gafas']),
      ]),
    ],
  },
  {
    slug: 'cuidado_auditivo',
    name: 'Cuidado auditivo',
    status: 'actual',
    aliases: [],
    notes: 'Higiene y protección auditiva de parafarmacia.',
    subcategories: [
      s('Higiene del oído', 'propuesto', 'Limpieza e higiene auricular.', [
        t('Spray de higiene auricular', 'propuesto', 'Agua de mar o spray ótico de higiene.', ['Spray oído']),
        t('Conos o velas de higiene auricular', 'propuesto', 'Accesorio de higiene, con advertencia de uso.', ['Conos oído']),
        t('Bastoncillos de seguridad', 'propuesto', 'Bastoncillo de tope.', ['Bastoncillo seguridad']),
      ]),
      s('Protección auditiva', 'propuesto', 'Tapones de protección.', [
        t('Tapones de protección frente al ruido', 'propuesto', 'Tapón antirruido.', ['Tapón ruido']),
        t('Tapones de protección frente al agua', 'propuesto', 'Tapón de baño.', ['Tapón agua']),
      ]),
    ],
  },
  {
    slug: 'cuidado_pies',
    name: 'Cuidado de los pies',
    status: 'actual',
    aliases: ['Cuidado de manos y pies'],
    notes: 'Cuidado específico del pie. La crema cotidiana de pies puede permanecer también como tipo de Higiene personal hasta validar el árbol.',
    subcategories: [
      s('Hidratación y durezas', 'propuesto', 'Cuidado de sequedad y durezas.', [
        t('Crema hidratante de pies', 'propuesto', 'Hidratante podal.', ['Crema pies secos']),
        t('Crema o lima para durezas', 'propuesto', 'Durezas y callosidades.', ['Crema durezas']),
        t('Desodorante de pies', 'propuesto', 'Desodorante podal.', ['Desodorante pies']),
      ]),
      s('Uñas y hongos de parafarmacia', 'propuesto', 'Cuidado de uñas. Un medicamento antifúngico sigue CIMA.', [
        t('Cuidado cosmético de uñas', 'propuesto', 'Esmalte o cuidado ungueal no medicamentoso.', ['Lápiz ungueal cosmético']),
      ]),
      s('Protección y confort', 'propuesto', 'Protectores y separadores.', [
        t('Protector de juanete o roce', 'propuesto', 'Protector.', ['Protector juanete']),
        t('Separador de dedos', 'propuesto', 'Separador.', ['Separador dedos']),
        t('Apósito para ampollas del pie', 'propuesto', 'Apósito podal.', ['Apósito ampollas pie']),
      ], [], ['Los apósitos generales están en Botiquín.']),
    ],
  },
  {
    slug: 'botiquin_primeros_auxilios',
    name: 'Botiquín y primeros auxilios',
    status: 'actual',
    aliases: ['Primeros auxilios y botiquín', 'Primeros auxilios y cuidado en casa'],
    notes: 'Curas y botiquín. Los dispositivos de medición más complejos se proponen en Equipamiento sanitario.',
    subcategories: [
      s('Antisépticos', 'actual', 'Antisépticos de uso cutáneo.', [
        t('Agua oxigenada de uso cutáneo', 'actual', 'Agua oxigenada.', ['Agua oxigenada']),
        t('Alcohol antiséptico para piel sana', 'actual', 'Alcohol.', ['Alcohol']),
        t('Antiséptico cutáneo de clorhexidina', 'actual', 'Clorhexidina cutánea.', ['Clorhexidina']),
        t('Antiséptico cutáneo de povidona yodada', 'actual', 'Povidona.', ['Povidona yodada']),
      ], [], ['Si CIMA clasifica el antiséptico como medicamento, conservar la referencia y no publicarla.']),
      s('Apósitos y curas', 'actual', 'Curas y apósitos.', [
        t('Tiritas o apósitos adhesivos surtidos', 'actual', 'Tirita.', ['Tirita']),
        t('Gasas estériles', 'actual', 'Gasa.', ['Gasa']),
        t('Esparadrapo o cinta médica', 'actual', 'Esparadrapo.', ['Esparadrapo']),
        t('Venda elástica', 'actual', 'Venda.', ['Venda']),
        t('Apósitos para ampollas', 'actual', 'Apósito de ampolla.', ['Apósito ampolla']),
        t('Apósitos resistentes al agua', 'actual', 'Apósito acuático.', ['Apósito agua']),
        t('Algodón', 'propuesto', 'Algodón de cura.', ['Algodón']),
        t('Apósito estéril', 'propuesto', 'Apósito estéril de cura.', ['Apósito estéril']),
        t('Gasas no estériles', 'propuesto', 'Gasa de algodón no estéril.', ['Gasa no estéril']),
        t('Venda de gasa o malla', 'propuesto', 'Venda no elástica de gasa o malla.', ['Venda de malla']),
      ]),
      s('Medición y cuidado en casa', 'actual', 'Botiquín doméstico básico.', [
        t('Termómetro digital', 'actual', 'Termómetro de botiquín.', ['Termómetro']),
        t('Suero fisiológico en monodosis', 'actual', 'Suero monodosis.', ['Suero fisiológico']),
        t('Bolsa reutilizable de frío o calor', 'actual', 'Bolsa frío/calor.', ['Bolsa frío']),
        t('Compresa de frío instantáneo', 'actual', 'Frío instantáneo.', ['Cold pack']),
      ], [], ['Tensiómetros y termómetros de gama se proponen también en Dispositivos de medición.']),
      s('Botiquín y emergencias', 'propuesto', 'Contenido y organización del botiquín.', [
        t('Botiquín vacío o equipado', 'propuesto', 'Botiquín.', ['Botiquín']),
        t('Manta térmica', 'propuesto', 'Manta de emergencia.', ['Manta térmica']),
        t('Guantes de un solo uso', 'propuesto', 'Guantes.', ['Guantes nitrilo']),
      ]),
    ],
  },
  {
    slug: 'equipamiento_sanitario',
    name: 'Equipamiento sanitario',
    status: 'actual',
    aliases: ['Accesorios y dispositivos'],
    notes: 'No crear la categoría Accesorios y dispositivos. Los dispositivos de medición se agrupan aquí.',
    subcategories: [
      s('Dispositivos de medición', 'propuesto', 'Aparatos de medición de uso doméstico.', [
        t('Tensiómetro', 'propuesto', 'Tensiómetro.', ['Tensiómetro de brazo']),
        t('Termómetro', 'propuesto', 'Termómetro clínico.', ['Termómetro infrarrojo']),
        t('Glucómetro y tiras', 'propuesto', 'Medición de glucemia de uso doméstico.', ['Glucómetro']),
        t('Pulsioxímetro', 'propuesto', 'Pulsioxímetro.', ['Pulsioxímetro']),
        t('Báscula', 'propuesto', 'Báscula de baño.', ['Báscula']),
      ], [], ['El termómetro digital de botiquín puede permanecer también en Botiquín hasta validar.']),
      s('Aerosoles y terapia respiratoria doméstica', 'propuesto', 'Equipos de aerosolterapia. Los medicamentos inhalados siguen CIMA.', [
        t('Nebulizador', 'propuesto', 'Nebulizador.', ['Nebulizador']),
        t('Cámara de inhalación', 'propuesto', 'Cámara espaciadora.', ['Cámara inhalación']),
      ]),
      s('Movilidad y vida diaria', 'propuesto', 'Pequeñas ayudas técnicas.', [
        t('Cojín antiescaras básico', 'propuesto', 'Cojín.', ['Cojín antiescaras']),
        t('Elevador de WC o asidero', 'propuesto', 'Ayuda de baño.', ['Asidero']),
      ]),
    ],
  },
  {
    slug: 'incontinencia_cuidado_mayor',
    name: 'Incontinencia y cuidado del mayor',
    status: 'actual',
    aliases: [],
    notes: 'Absorbentes y cuidado de la persona mayor. Conservar las referencias SNS de absorbentes.',
    subcategories: [
      s('Absorbentes de incontinencia', 'propuesto', 'Absorbentes anatómicos y elásticos.', [
        t('Absorbente anatómico de día', 'propuesto', 'Absorbente de día.', ['Absorbente día']),
        t('Absorbente anatómico de noche', 'propuesto', 'Absorbente de noche.', ['Absorbente noche']),
        t('Absorbente rectangular', 'propuesto', 'Absorbente rectangular, de día o de noche.', ['Absorbente rectangular']),
        t('Pants o absorbente elástico', 'propuesto', 'Pants.', ['Pants incontinencia']),
        t('Salvacamas', 'propuesto', 'Empapador.', ['Salvacamas']),
      ]),
      s('Sondas y recogida de orina', 'propuesto', 'Sondas, colectores y bolsas de recogida.', [
        t('Sonda vesical', 'propuesto', 'Sonda.', ['Sonda vesical']),
        t('Bolsa de recogida de orina', 'propuesto', 'Bolsa de orina.', ['Bolsa orina']),
        t('Colector de orina', 'propuesto', 'Colector para conectar a una bolsa de orina.', ['Colector de orina']),
        t('Dispositivo oclusivo de incontinencia', 'propuesto', 'Sistema oclusivo de incontinencia urinaria o anal.', ['Obturador anal']),
        t('Sonda rectal o gástrica', 'propuesto', 'Sonda no urinaria.', ['Sonda rectal']),
      ], [], ['Conservar la naturaleza SNS_ACCESSORY; no tratarlas como parafarmacia publicable automática.']),
      s('Ostomía', 'propuesto', 'Bolsas, apósitos y accesorios para colostomía, ileostomía y urostomía.', [
        t('Bolsa de ostomía', 'propuesto', 'Bolsa de colostomía, ileostomía o urostomía. El tipo de ostomía es un atributo.', ['Bolsa de colostomía']),
        t('Apósito o placa para bolsa de ostomía', 'propuesto', 'Placa o apósito que fija la bolsa.', ['Placa de ostomía']),
        t('Accesorio de ostomía', 'propuesto', 'Cinturones, pinzas, fundas, filtros y gelificadores.', ['Cinturón de ostomía']),
        t('Irrigación y continencia de colostomía', 'propuesto', 'Sistemas de irrigación y continencia de colostomía.', ['Sistema de irrigación']),
      ], [], ['No afecta solo a personas mayores: confirmar si esta subcategoría debe estar aquí o en Equipamiento sanitario.']),
      s('Higiene y cuidado del mayor', 'propuesto', 'Higiene de la persona dependiente.', [
        t('Toallitas de higiene del mayor', 'propuesto', 'Toallitas.', ['Toallitas adulto']),
        t('Esponja jabonosa', 'propuesto', 'Higiene sin agua.', ['Esponja jabonosa']),
        t('Crema barrera de incontinencia', 'propuesto', 'Protección cutánea.', ['Crema barrera']),
      ]),
    ],
  },
  {
    slug: 'deporte_recuperacion',
    name: 'Deporte y recuperación',
    status: 'actual',
    aliases: ['Deporte'],
    notes: 'Material y recuperación física. La nutrición deportiva permanece en Nutrición y dietética.',
    subcategories: [
      s('Recuperación muscular', 'propuesto', 'Geles y cuidados de recuperación.', [
        t('Gel de recuperación', 'propuesto', 'Gel de masaje deportivo.', ['Gel recuperación']),
        t('Crema de masaje deportivo', 'propuesto', 'Crema de masaje.', ['Crema masaje']),
        t('Spray de frío deportivo', 'propuesto', 'Frío tópico deportivo.', ['Spray frío']),
      ]),
      s('Vendajes y sujeción deportiva', 'propuesto', 'Vendaje funcional.', [
        t('Venda neuromuscular', 'propuesto', 'Kinesiotape.', ['Tape neuromuscular']),
        t('Venda cohesiva', 'propuesto', 'Venda cohesiva.', ['Venda cohesiva']),
      ], [], ['Solapa con Ortopedia; el uso deportivo puede ir aquí si está documentado.']),
      s('Protecciones deportivas', 'propuesto', 'Protecciones de práctica deportiva.', [
        t('Coderas o rodilleras deportivas', 'propuesto', 'Protección deportiva.', ['Rodillera deportiva']),
      ]),
    ],
  },
  {
    slug: 'salud_respiratoria',
    name: 'Salud respiratoria',
    status: 'actual',
    aliases: [],
    notes: 'Higiene y confort respiratorio de parafarmacia. Inhaladores medicamento siguen CIMA.',
    subcategories: [
      s('Higiene nasal', 'propuesto', 'Lavados y higiene nasal.', [
        t('Suero o agua de mar nasal', 'propuesto', 'Lavado nasal.', ['Agua de mar']),
        t('Aspirador nasal', 'propuesto', 'Aspirador.', ['Aspirador nasal']),
        t('Tiras nasales', 'propuesto', 'Tira nasal.', ['Tira nasal']),
      ]),
      s('Confort respiratorio', 'propuesto', 'Humidificación y confort.', [
        t('Humidificador', 'propuesto', 'Humidificador.', ['Humidificador']),
        t('Parche o bálsamo respiratorio cosmético', 'propuesto', 'Bálsamo de uso externo.', ['Bálsamo pectoral cosmético']),
      ]),
      s('Traqueotomía y laringectomía', 'propuesto', 'Cánulas, filtros y apósitos.', [
        t('Cánula de traqueotomía o laringectomía', 'propuesto', 'Cánula, fenestrada o no.', ['Cánula de traqueotomía']),
        t('Filtro o apósito de laringectomía', 'propuesto', 'Filtro y su apósito de fijación.', ['Filtro de laringectomía']),
      ]),
    ],
  },
  {
    slug: 'repelentes_proteccion',
    name: 'Repelentes y protección',
    status: 'actual',
    aliases: [],
    notes: 'Repelentes y protección frente a insectos. Hoy algunos tipos están en el Maestro bajo Bienestar.',
    subcategories: [
      s('Repelentes', 'propuesto', 'Repelentes de insectos.', [
        t('Repelente de insectos para adultos', 'propuesto', 'Repelente adulto.', ['Repelente adulto']),
        t('Repelente de insectos infantil', 'propuesto', 'Repelente infantil.', ['Repelente infantil']),
        t('Repelente ambiental', 'propuesto', 'Difusor o aparato ambiental.', ['Difusor antimosquitos']),
      ]),
      s('Cuidado tras picaduras', 'propuesto', 'Alivio cosmético tras picadura.', [
        t('Roll-on o gel post-picadura', 'propuesto', 'Cuidado post-picadura.', ['Roll-on picaduras']),
      ], [], ['El tipo actual está en Cuidado estacional del Maestro de 100 tipos.']),
    ],
  },
  {
    slug: 'mascotas',
    name: 'Mascotas',
    status: 'actual',
    aliases: [],
    notes: 'Parafarmacia veterinaria de venta en farmacia. Un medicamento veterinario no se trata como parafarmacia humana.',
    subcategories: [
      s('Higiene de mascotas', 'propuesto', 'Higiene animal.', [
        t('Champú para mascotas', 'propuesto', 'Champú animal.', ['Champú perro']),
        t('Toallitas o higiene ocular animal', 'propuesto', 'Higiene.', ['Toallitas mascota']),
      ]),
      s('Antiparasitarios de parafarmacia', 'propuesto', 'Collares y pipetas si no son medicamento veterinario.', [
        t('Collar antiparasitario', 'propuesto', 'Collar.', ['Collar antiparasitario']),
        t('Pipeta antiparasitaria', 'propuesto', 'Pipeta, si su naturaleza lo permite.', ['Pipeta']),
      ], [], ['Si es medicamento veterinario, no publicarlo en el catálogo de parafarmacia humana.']),
      s('Cuidado y accesorios', 'propuesto', 'Cuidado general.', [
        t('Snack o complemento para mascotas', 'propuesto', 'Complemento animal.', ['Snack dental perro']),
        t('Empapador o higiene del hábitat', 'propuesto', 'Higiene del entorno.', ['Empapador mascota']),
      ]),
    ],
  },
  {
    slug: 'belleza_maquillaje',
    name: 'Belleza y maquillaje',
    status: 'actual',
    aliases: [],
    notes: 'Maquillaje y belleza. El cuidado dermocosmético permanece en Dermocosmética.',
    subcategories: [
      s('Maquillaje facial', 'propuesto', 'Maquillaje del rostro.', [
        t('Base de maquillaje', 'propuesto', 'Base.', ['Base maquillaje']),
        t('Corrector', 'propuesto', 'Corrector.', ['Corrector']),
        t('Polvos', 'propuesto', 'Polvos.', ['Polvos compactos']),
      ]),
      s('Maquillaje de ojos y labios', 'propuesto', 'Ojos y labios.', [
        t('Máscara de pestañas', 'propuesto', 'Máscara.', ['Máscara']),
        t('Barra o gloss labial', 'propuesto', 'Labial de color.', ['Barra de labios']),
      ]),
      s('Manicura y desmaquillado de uñas', 'propuesto', 'Uñas de belleza.', [
        t('Esmalte de uñas', 'propuesto', 'Esmalte.', ['Esmalte']),
        t('Quitaesmalte', 'propuesto', 'Quitaesmalte.', ['Quitaesmalte']),
      ]),
      s('Accesorios de belleza', 'propuesto', 'Útiles de aplicación.', [
        t('Brocha o esponja de maquillaje', 'propuesto', 'Útil.', ['Esponja maquillaje']),
        t('Discos o bastoncillos de belleza', 'propuesto', 'Discos desmaquillantes de algodón.', ['Discos algodón']),
      ]),
    ],
  },
  {
    slug: 'otros_productos',
    name: 'Otros productos',
    status: 'actual',
    aliases: [],
    notes: 'Solo para referencias que no encajan tras revisión. No usar como cajón automático.',
    subcategories: [
      s('Pendiente de revisión humana', 'propuesto', 'Referencias sin encaje claro tras reglas y evidencia.', [
        t('Producto de parafarmacia sin tipo asignado', 'propuesto', 'Excepción documentada.', ['Referencia dudosa']),
      ]),
      s('Accesorios generales de farmacia', 'propuesto', 'Accesorios no sanitarios específicos.', [
        t('Bolsa o neceser', 'propuesto', 'Accesorio general.', ['Neceser']),
      ]),
    ],
  },
];

/** Parejas parecidas que debe decidir el SuperAdmin. No se fusionan solas. */
export const TAXONOMY_DECISIONS: ReadonlyArray<{ types: [string, string]; question: string }> = [
  { types: ['Gel exfoliante', 'Exfoliante facial suave'], question: 'El gel es un formato. ¿Se elimina este tipo y se usa el atributo Formato?' },
  { types: ['Hidratante seborregulador', 'Hidratante facial para piel mixta o grasa'], question: '¿Es un tipo distinto o basta con el tipo actual?' },
  { types: ['Cuidado calmante facial', 'Hidratante facial para piel sensible'], question: '¿Es un tipo distinto o basta con el tipo actual y el atributo Tipo de piel?' },
  { types: ['Contorno de ojos antiedad', 'Contorno de ojos'], question: 'Antiedad es una necesidad. ¿Se mantiene un solo contorno de ojos?' },
  { types: ['Gel de ducha para piel sensible', 'Limpiador corporal sin jabón'], question: '¿Se mantiene o se resuelve con el atributo Tipo de piel?' },
  { types: ['Roll-on o gel post-picadura', 'Producto para el cuidado de la piel tras picaduras'], question: '¿Se traslada el tipo actual a Repelentes y protección y se elimina el nuevo?' },
  { types: ['Termómetro', 'Termómetro digital'], question: '¿Un solo tipo? ¿En Botiquín o en Equipamiento sanitario?' },
  { types: ['Crema hidratante de pies', 'Crema para pies'], question: '¿Un solo tipo? ¿En Higiene personal o en Cuidado de los pies?' },
  { types: ['Apósito para ampollas del pie', 'Apósitos para ampollas'], question: '¿Basta con el tipo actual de Botiquín?' },
  { types: ['Aspirador nasal infantil', 'Aspirador nasal'], question: '¿Un solo tipo con el atributo Público?' },
  { types: ['Toallitas para el cambio de pañal', 'Toallitas infantiles'], question: '¿Un solo tipo?' },
  { types: ['Fibra de uso digestivo', 'Fibra complementaria'], question: '¿Un solo tipo? ¿En Salud digestiva o en Vitaminas y complementos?' },
  { types: ['Coderas o rodilleras deportivas', 'Rodillera'], question: '¿Se separa el uso deportivo del ortopédico?' },
];

/** Las 5 subcategorías que ya existen en la base de datos y su sitio en el árbol propuesto. */
export const PERSISTED_SUBCATEGORIES: ReadonlyArray<{ slug: string; name: string; proposed: string }> = [
  { slug: 'facial_limpieza', name: 'Limpieza facial', proposed: 'Dermocosmética / Limpieza facial' },
  { slug: 'facial_hidratacion', name: 'Hidratación facial', proposed: 'Dermocosmética / Hidratación facial' },
  { slug: 'higiene_bebe', name: 'Higiene bebé', proposed: 'Bebé e infantil / Higiene infantil' },
  { slug: 'solar_adulto', name: 'Solar adulto', proposed: 'Protección solar / Protección facial y Protección corporal' },
  { slug: 'solar_infantil', name: 'Solar infantil', proposed: 'Protección solar / Protección infantil' },
];

const CATEGORY_CODES: Record<string, string> = {
  dermocosmetica: 'DER', higiene_personal: 'HIG', salud_bucodental: 'BUC', cuidado_capilar: 'CAP',
  proteccion_solar: 'SOL', bebe_infantil: 'BEB', embarazo_maternidad: 'EMB', nutricion_dietetica: 'NUT',
  vitaminas_complementos: 'VIT', herboristeria_fitoterapia: 'HER', salud_digestiva: 'DIG', descanso_bienestar: 'DES',
  sexualidad_salud_intima: 'SEX', ortopedia: 'ORT', optica_cuidado_ocular: 'OPT', cuidado_auditivo: 'AUD',
  cuidado_pies: 'PIE', botiquin_primeros_auxilios: 'BOT', equipamiento_sanitario: 'EQU', incontinencia_cuidado_mayor: 'INC',
  deporte_recuperacion: 'DEP', salud_respiratoria: 'RES', repelentes_proteccion: 'REP', mascotas: 'MAS',
  belleza_maquillaje: 'BEL', otros_productos: 'OTR',
};

export function completeTaxonomyRows(): CompleteTaxonomyRow[] {
  const current = new Map(MASTER_TAXONOMY.map((entry) => [foldTaxonomy(entry.family), entry]));
  const rows: CompleteTaxonomyRow[] = [];
  for (const category of COMPLETE_TAXONOMY) {
    let position = 0;
    for (const subcategory of category.subcategories) {
      for (const type of subcategory.types) {
        position += 1;
        const master = current.get(foldTaxonomy(type.name));
        const samePlace = Boolean(master)
          && foldTaxonomy(master!.category) === foldTaxonomy(category.name)
          && foldTaxonomy(master!.subcategory) === foldTaxonomy(subcategory.name);
        const decisions = TAXONOMY_DECISIONS
          .filter((item) => item.types.includes(type.name))
          .map((item) => `Parecido a «${item.types.find((name) => name !== type.name)}». ${item.question}`);
        rows.push({
          id: `${CATEGORY_CODES[category.slug] ?? category.slug}-${String(position).padStart(3, '0')}`,
          category: category.name,
          subcategory: subcategory.name,
          productType: type.name,
          definition: type.definition,
          examples: type.examples.join('; '),
          aliases: [...new Set([...type.aliases, ...subcategory.aliases])].join('; '),
          status: !master ? 'Propuesto' : samePlace ? 'Actual' : 'Actual, con cambio de sitio propuesto',
          overlaps: [...decisions, ...subcategory.overlaps].join(' '),
          currentLocation: master ? `${master.category} / ${master.subcategory}` : '',
        });
      }
    }
  }
  return rows;
}

export function completeTaxonomyCoverage() {
  const official = listCommercialCategories();
  const slugs = new Set(COMPLETE_TAXONOMY.map((item) => item.slug));
  return {
    officialCategories: official.length,
    proposedCategories: COMPLETE_TAXONOMY.length,
    missingOfficial: official.filter((item) => !slugs.has(item.slug)).map((item) => item.slug),
    extraCategories: COMPLETE_TAXONOMY.filter((item) => !official.some((category) => category.slug === item.slug)).map((item) => item.slug),
    rows: completeTaxonomyRows().length,
    needs: TAXONOMY_NEEDS.length,
    attributes: TAXONOMY_ATTRIBUTES.length,
  };
}
