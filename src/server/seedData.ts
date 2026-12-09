export const SEED_IMAGES = {
  cub: '/src/assets/images/moto_cub_street_1795147026311.jpg',
  scooter: '/src/assets/images/moto_scooter_pcx_1795147026469.jpg',
  street: '/src/assets/images/moto_street_cg_1795147025649.jpg',
  naked: '/src/assets/images/moto_naked_hornet_1795147026272.jpg',
  trail: '/src/assets/images/moto_trail_adventure_1795147025806.jpg',
  touring: '/src/assets/images/moto_touring_africa_1795147026835.jpg',
  offroad: '/src/assets/images/moto_offroad_crf_1795147026744.jpg',
  ogBanner: '/assets/aistudio/open-graph_0af5280d.webp',
};

export const INITIAL_SEGMENTS = [
  { slug: 'cub_scooter', name: 'Street', visible: 1, sort_order: 1 },
  { slug: 'street_trail', name: 'Adventure', visible: 1, sort_order: 2 },
  { slug: 'off_road', name: 'Off Road', visible: 1, sort_order: 3 },
];

export const INITIAL_REVISION_TABS = [
  { revision_number: 1, label: '1ª Revisão', subtitle: '1.000 km ou 6 meses', visible: 1, sort_order: 1 },
  { revision_number: 2, label: '2ª Revisão', subtitle: '6.000 km ou 12 meses', visible: 1, sort_order: 2 },
  { revision_number: 3, label: '3ª Revisão', subtitle: '12.000 km ou 18 meses', visible: 0, sort_order: 3 },
  { revision_number: 4, label: '4ª Revisão', subtitle: '18.000 km ou 24 meses', visible: 0, sort_order: 4 },
  { revision_number: 5, label: '5ª Revisão', subtitle: '24.000 km ou 30 meses', visible: 0, sort_order: 5 },
  { revision_number: 6, label: '6ª Revisão', subtitle: '30.000 km ou 36 meses', visible: 0, sort_order: 6 },
  { revision_number: 7, label: '7ª Revisão', subtitle: '36.000 km ou 42 meses', visible: 0, sort_order: 7 },
];

export interface SeedPartItem {
  code: string;
  description: string;
  unit: string;
  default_qty: number;
  price: number;
  mode: string;
  is_optional: number;
  descricao_recomendacao?: string;
  microwork_price: number | null;
  sync_status: string;
}

export const INITIAL_PARTS: SeedPartItem[] = [
  {
    code: '91302PA9003',
    description: 'Anel de Vedação',
    unit: 'UN',
    default_qty: 1,
    price: 40.49,
    mode: 'auto',
    is_optional: 0,
    microwork_price: 40.49,
    sync_status: 'Sincronizado',
  },
  {
    code: '91302KF0003',
    description: 'Anel de Vedação',
    unit: 'UN',
    default_qty: 1,
    price: 63.95,
    mode: 'auto',
    is_optional: 0,
    microwork_price: 63.95,
    sync_status: 'Sincronizado',
  },
  {
    code: '90401KRMR20',
    description: 'Arruela Plana 12mm',
    unit: 'UN',
    default_qty: 1,
    price: 11.51,
    mode: 'auto',
    is_optional: 0,
    microwork_price: 11.51,
    sync_status: 'Sincronizado',
  },
  {
    code: '15412HM5A10',
    description: 'Filtro de Óleo',
    unit: 'UN',
    default_qty: 1,
    price: 126.70,
    mode: 'auto',
    is_optional: 0,
    microwork_price: 126.70,
    sync_status: 'Sincronizado',
  },
  {
    code: '15410MFJD01',
    description: 'Filtro de Óleo Cartucho',
    unit: 'UN',
    default_qty: 1,
    price: 276.84,
    mode: 'auto',
    is_optional: 0,
    microwork_price: 276.84,
    sync_status: 'Sincronizado',
  },
  {
    code: '15412MGSD21',
    description: 'Filtro de Óleo Embreagem',
    unit: 'UN',
    default_qty: 1,
    price: 177.25,
    mode: 'auto',
    is_optional: 0,
    microwork_price: 177.25,
    sync_status: 'Sincronizado',
  },
  {
    code: '06155LUB015',
    description: 'Kit Limpeza e Lubrificação',
    unit: 'UN',
    default_qty: 1,
    price: 70.00,
    mode: 'manual',
    is_optional: 1,
    descricao_recomendacao:
      'Mantém a transmissão e os componentes móveis limpos e lubrificados, prevenindo corrosão e desgaste prematuro.',
    microwork_price: null,
    sync_status: 'Manual',
  },
  {
    code: '1000 000',
    description: 'Limpa Bico',
    unit: 'UN',
    default_qty: 1,
    price: 59.00,
    mode: 'manual',
    is_optional: 0,
    microwork_price: null,
    sync_status: 'Manual',
  },
  {
    code: '1000 040 100',
    description: 'Redutor de Atrito [Opcional]',
    unit: 'UN',
    default_qty: 1,
    price: 59.50,
    mode: 'manual',
    is_optional: 1,
    descricao_recomendacao:
      'Reduz o atrito interno do motor, melhora a proteção térmica do lubrificante e aumenta a durabilidade das peças.',
    microwork_price: null,
    sync_status: 'Manual',
  },
  {
    code: '08233M99200',
    description: 'Óleo Motor',
    unit: 'ML',
    default_qty: 1000,
    price: 7.00,
    mode: 'auto',
    is_optional: 0,
    microwork_price: 7.00,
    sync_status: 'Sincronizado',
  },
  {
    code: '082342MAK1LD1',
    description: 'Óleo Motor 4,2L Full Synthetic',
    unit: 'UN',
    default_qty: 1,
    price: 475.00,
    mode: 'auto',
    is_optional: 0,
    microwork_price: 475.00,
    sync_status: 'Sincronizado',
  },
  {
    code: '17211KVSF00',
    description: 'Elemento Filtro de Ar (CG 160 / NXR Bros 160)',
    unit: 'UN',
    default_qty: 1,
    price: 86.14,
    mode: 'auto',
    is_optional: 0,
    microwork_price: 86.14,
    sync_status: 'Sincronizado',
  },
  {
    code: '31916KRM841',
    description: 'Vela de Ignição CPR8EA-9',
    unit: 'UN',
    default_qty: 1,
    price: 50.91,
    mode: 'auto',
    is_optional: 0,
    microwork_price: 50.91,
    sync_status: 'Sincronizado',
  },
  {
    code: '082332MB024',
    description: 'Óleo Scooter 1L',
    unit: 'UN',
    default_qty: 1,
    price: 72.00,
    mode: 'auto',
    is_optional: 0,
    microwork_price: 72.00,
    sync_status: 'Sincronizado',
  },
  // Peças e Kits Oficiais Honda (Manual Abril/2026 - 1ª à 7ª Revisão)
  {
    code: '12365-K1M-T00',
    description: 'Guarnição Tampa Válvula ADM (POP 110i)',
    unit: 'UN',
    default_qty: 1,
    price: 0,
    mode: 'auto',
    is_optional: 0,
    microwork_price: null,
    sync_status: 'Aguardando sync',
  },
  {
    code: '12375-K1M-T00',
    description: 'Guarnição Tampa Válvula ESC (POP 110i)',
    unit: 'UN',
    default_qty: 1,
    price: 0,
    mode: 'auto',
    is_optional: 0,
    microwork_price: null,
    sync_status: 'Aguardando sync',
  },
  {
    code: '91356-KWV-000',
    description: 'Anel de Vedação Válvula (POP 110i)',
    unit: 'UN',
    default_qty: 1,
    price: 0,
    mode: 'auto',
    is_optional: 0,
    microwork_price: null,
    sync_status: 'Aguardando sync',
  },
  {
    code: '91303-KRM-840',
    description: 'Anel O-Ring Tampa Válvula',
    unit: 'UN',
    default_qty: 1,
    price: 0,
    mode: 'auto',
    is_optional: 0,
    microwork_price: null,
    sync_status: 'Aguardando sync',
  },
  {
    code: '11394-K1M-T01',
    description: 'Junta Tampa Direita Motor (POP 110i)',
    unit: 'UN',
    default_qty: 1,
    price: 0,
    mode: 'auto',
    is_optional: 0,
    microwork_price: null,
    sync_status: 'Aguardando sync',
  },
  {
    code: '15439-K09-C51',
    description: 'Junta Rotor Filtro Centrífugo',
    unit: 'UN',
    default_qty: 1,
    price: 0,
    mode: 'auto',
    is_optional: 0,
    microwork_price: null,
    sync_status: 'Aguardando sync',
  },
  {
    code: '17211-KWG-B00',
    description: 'Elemento Filtro de Ar (POP 110i)',
    unit: 'UN',
    default_qty: 1,
    price: 0,
    mode: 'auto',
    is_optional: 0,
    microwork_price: null,
    sync_status: 'Aguardando sync',
  },
  {
    code: '0123BK62305',
    description: 'Kit Revisão 3ª/5ª (POP 110i)',
    unit: 'UN',
    default_qty: 1,
    price: 0,
    mode: 'auto',
    is_optional: 0,
    microwork_price: null,
    sync_status: 'Aguardando sync',
  },
  {
    code: '12391-K1H-B51',
    description: 'Guarnição Tampa Válvula (BIZ 125)',
    unit: 'UN',
    default_qty: 1,
    price: 0,
    mode: 'auto',
    is_optional: 0,
    microwork_price: null,
    sync_status: 'Aguardando sync',
  },
  {
    code: '11394-K1H-B51',
    description: 'Junta Tampa Direita Centrífugo (BIZ 125)',
    unit: 'UN',
    default_qty: 1,
    price: 0,
    mode: 'auto',
    is_optional: 0,
    microwork_price: null,
    sync_status: 'Aguardando sync',
  },
  {
    code: '0123BK1H305',
    description: 'Kit Revisão 3ª/5ª (BIZ 125)',
    unit: 'UN',
    default_qty: 1,
    price: 0,
    mode: 'auto',
    is_optional: 0,
    microwork_price: null,
    sync_status: 'Aguardando sync',
  },
  {
    code: '31917-KPH-901',
    description: 'Vela de Ignição (BIZ 125)',
    unit: 'UN',
    default_qty: 1,
    price: 0,
    mode: 'auto',
    is_optional: 0,
    microwork_price: null,
    sync_status: 'Aguardando sync',
  },
  {
    code: '18291-GE2-920',
    description: 'Junta Escape (BIZ 125)',
    unit: 'UN',
    default_qty: 1,
    price: 0,
    mode: 'auto',
    is_optional: 0,
    microwork_price: null,
    sync_status: 'Aguardando sync',
  },
  {
    code: '17220-K1H-B50',
    description: 'Elemento Filtro de Ar (BIZ 125)',
    unit: 'UN',
    default_qty: 1,
    price: 0,
    mode: 'auto',
    is_optional: 0,
    microwork_price: null,
    sync_status: 'Aguardando sync',
  },
  {
    code: '90401-KWP-F00',
    description: 'Arruela Dreno Óleo (Scooter)',
    unit: 'UN',
    default_qty: 1,
    price: 0,
    mode: 'auto',
    is_optional: 0,
    microwork_price: null,
    sync_status: 'Aguardando sync',
  },
  {
    code: '12391-K0L-D01',
    description: 'Junta Tampa Cabeçote (ELITE 125)',
    unit: 'UN',
    default_qty: 1,
    price: 0,
    mode: 'auto',
    is_optional: 0,
    microwork_price: null,
    sync_status: 'Aguardando sync',
  },
  {
    code: '90543-MV9-670',
    description: 'Coxim Tampa Cabeçote',
    unit: 'UN',
    default_qty: 1,
    price: 0,
    mode: 'auto',
    is_optional: 0,
    microwork_price: null,
    sync_status: 'Aguardando sync',
  },
  {
    code: '31918-K0L-D01',
    description: 'Vela de Ignição (ELITE 125)',
    unit: 'UN',
    default_qty: 1,
    price: 0,
    mode: 'auto',
    is_optional: 0,
    microwork_price: null,
    sync_status: 'Aguardando sync',
  },
  {
    code: '17210-K1J-D00',
    description: 'Elemento Filtro de Ar (ELITE 125)',
    unit: 'UN',
    default_qty: 1,
    price: 0,
    mode: 'auto',
    is_optional: 0,
    microwork_price: null,
    sync_status: 'Aguardando sync',
  },
  {
    code: '23100-K0L-DK1',
    description: 'Correia de Transmissão (ELITE 125)',
    unit: 'UN',
    default_qty: 1,
    price: 0,
    mode: 'auto',
    is_optional: 0,
    microwork_price: null,
    sync_status: 'Aguardando sync',
  },
  {
    code: '12391-K0R-V01',
    description: 'Guarnição Tampa Válvula (PCX 160 / ADV 160)',
    unit: 'UN',
    default_qty: 1,
    price: 0,
    mode: 'auto',
    is_optional: 0,
    microwork_price: null,
    sync_status: 'Aguardando sync',
  },
  {
    code: '0904BK0R305',
    description: 'Kit Revisão 3ª (PCX 160 / ADV 160)',
    unit: 'UN',
    default_qty: 1,
    price: 0,
    mode: 'auto',
    is_optional: 0,
    microwork_price: null,
    sync_status: 'Aguardando sync',
  },
  {
    code: '31917-K0R-V01',
    description: 'Vela de Ignição (PCX 160 / ADV 160)',
    unit: 'UN',
    default_qty: 1,
    price: 0,
    mode: 'auto',
    is_optional: 0,
    microwork_price: null,
    sync_status: 'Aguardando sync',
  },
  {
    code: '11395-K1N-V01',
    description: 'Junta Tampa Esquerda (PCX 160)',
    unit: 'UN',
    default_qty: 1,
    price: 0,
    mode: 'auto',
    is_optional: 0,
    microwork_price: null,
    sync_status: 'Aguardando sync',
  },
  {
    code: '11395-K1Z-J11',
    description: 'Junta Tampa Esquerda (ADV 160)',
    unit: 'UN',
    default_qty: 1,
    price: 0,
    mode: 'auto',
    is_optional: 0,
    microwork_price: null,
    sync_status: 'Aguardando sync',
  },
  {
    code: '17210-K1Z-T00',
    description: 'Elemento Filtro de Ar (PCX 160 / ADV 160)',
    unit: 'UN',
    default_qty: 1,
    price: 0,
    mode: 'auto',
    is_optional: 0,
    microwork_price: null,
    sync_status: 'Aguardando sync',
  },
  {
    code: '23100-K1Z-J11',
    description: 'Correia de Transmissão (PCX 160 / ADV 160)',
    unit: 'UN',
    default_qty: 1,
    price: 0,
    mode: 'auto',
    is_optional: 0,
    microwork_price: null,
    sync_status: 'Aguardando sync',
  },
  {
    code: '0123BKRE305',
    description: 'Kit Revisão 2ª/6ª (CG 160 / Bros 160 / XRE 190)',
    unit: 'UN',
    default_qty: 1,
    price: 0,
    mode: 'auto',
    is_optional: 0,
    microwork_price: null,
    sync_status: 'Aguardando sync',
  },
  {
    code: '0123DKRE305',
    description: 'Kit Revisão 3ª/5ª (CG 160 / Bros 160 / XRE 190)',
    unit: 'UN',
    default_qty: 1,
    price: 0,
    mode: 'auto',
    is_optional: 0,
    microwork_price: null,
    sync_status: 'Aguardando sync',
  },
  {
    code: '12391-K1S-900',
    description: 'Junta Tampa Cabeçote (CG 160 / Bros 160 / XRE 190)',
    unit: 'UN',
    default_qty: 1,
    price: 0,
    mode: 'auto',
    is_optional: 0,
    microwork_price: null,
    sync_status: 'Aguardando sync',
  },
  {
    code: '12395-KRE-G00',
    description: 'Anel de Vedação (CG 160 / Bros 160 / XRE 190)',
    unit: 'UN',
    default_qty: 1,
    price: 0,
    mode: 'auto',
    is_optional: 0,
    microwork_price: null,
    sync_status: 'Aguardando sync',
  },
  {
    code: '91305-KRM-840',
    description: 'Anel O-Ring (CG 160 / Bros 160 / XRE 190)',
    unit: 'UN',
    default_qty: 1,
    price: 0,
    mode: 'auto',
    is_optional: 0,
    microwork_price: null,
    sync_status: 'Aguardando sync',
  },
  {
    code: '15459-K70-630',
    description: 'Junta Filtro Centrífugo (CG 160 / Bros 160 / XRE 190)',
    unit: 'UN',
    default_qty: 1,
    price: 0,
    mode: 'auto',
    is_optional: 0,
    microwork_price: null,
    sync_status: 'Aguardando sync',
  },
  {
    code: '11393-KVS-M21',
    description: 'Junta Tampa Direita (CG 160 / Bros 160 / XRE 190)',
    unit: 'UN',
    default_qty: 1,
    price: 0,
    mode: 'auto',
    is_optional: 0,
    microwork_price: null,
    sync_status: 'Aguardando sync',
  },
  {
    code: '18291-MN5-650',
    description: 'Junta Escape (CG 160)',
    unit: 'UN',
    default_qty: 1,
    price: 0,
    mode: 'auto',
    is_optional: 0,
    microwork_price: null,
    sync_status: 'Aguardando sync',
  },
  {
    code: '17211-K1S-900',
    description: 'Elemento Filtro de Ar (XRE 190)',
    unit: 'UN',
    default_qty: 1,
    price: 0,
    mode: 'auto',
    is_optional: 0,
    microwork_price: null,
    sync_status: 'Aguardando sync',
  },
  {
    code: '91302-KPF-960',
    description: 'Anel O-Ring Filtro de Óleo (300cc)',
    unit: 'UN',
    default_qty: 1,
    price: 0,
    mode: 'auto',
    is_optional: 0,
    microwork_price: null,
    sync_status: 'Aguardando sync',
  },
  {
    code: '0904BK2K305',
    description: 'Kit Revisão 3ª/5ª (CB 300F Twister)',
    unit: 'UN',
    default_qty: 1,
    price: 0,
    mode: 'auto',
    is_optional: 0,
    microwork_price: null,
    sync_status: 'Aguardando sync',
  },
  {
    code: '16910-KVK-B22',
    description: 'Filtro de Combustível (CB 300F Twister / Sahara 300)',
    unit: 'UN',
    default_qty: 1,
    price: 0,
    mode: 'auto',
    is_optional: 0,
    microwork_price: null,
    sync_status: 'Aguardando sync',
  },
  {
    code: '16910-KWT-305',
    description: 'Filtro de Combustível (XR 300L Tornado)',
    unit: 'UN',
    default_qty: 1,
    price: 0,
    mode: 'auto',
    is_optional: 0,
    microwork_price: null,
    sync_status: 'Aguardando sync',
  },
  {
    code: '12391-K2K-D00',
    description: 'Guarnição Tampa Cabeçote (300cc)',
    unit: 'UN',
    default_qty: 1,
    price: 0,
    mode: 'auto',
    is_optional: 0,
    microwork_price: null,
    sync_status: 'Aguardando sync',
  },
  {
    code: '17211-K2K-D00',
    description: 'Elemento Filtro de Ar (CB 300F Twister / Sahara 300)',
    unit: 'UN',
    default_qty: 1,
    price: 0,
    mode: 'auto',
    is_optional: 0,
    microwork_price: null,
    sync_status: 'Aguardando sync',
  },
  {
    code: '17211-K3H-B00',
    description: 'Elemento Filtro de Ar (XR 300L Tornado)',
    unit: 'UN',
    default_qty: 1,
    price: 0,
    mode: 'auto',
    is_optional: 0,
    microwork_price: null,
    sync_status: 'Aguardando sync',
  },
  {
    code: '15410-MFJ-D02',
    description: 'Filtro de Óleo Cartucho (CB Hornet 500 / NX 500)',
    unit: 'UN',
    default_qty: 1,
    price: 0,
    mode: 'auto',
    is_optional: 0,
    microwork_price: null,
    sync_status: 'Aguardando sync',
  },
  {
    code: '17211-MKP-J00',
    description: 'Elemento Filtro de Ar (Linha 500)',
    unit: 'UN',
    default_qty: 1,
    price: 0,
    mode: 'auto',
    is_optional: 0,
    microwork_price: null,
    sync_status: 'Aguardando sync',
  },
  {
    code: '12391-MGZ-J00',
    description: 'Junta Tampa Cabeçote (Linha 500)',
    unit: 'UN',
    default_qty: 1,
    price: 0,
    mode: 'auto',
    is_optional: 0,
    microwork_price: null,
    sync_status: 'Aguardando sync',
  },
];

export const INITIAL_MODELS = [
  { name: 'POP 110i', segment_slug: 'cub_scooter', image_url: SEED_IMAGES.cub, hidden: 0, sort_order: 1, profile: 'cub800' },
  { name: 'BIZ 125', segment_slug: 'cub_scooter', image_url: SEED_IMAGES.cub, hidden: 0, sort_order: 2, profile: 'cub800' },
  { name: 'ELITE 125', segment_slug: 'cub_scooter', image_url: SEED_IMAGES.scooter, hidden: 0, sort_order: 3, profile: 'scooter' },
  { name: 'CG 160', segment_slug: 'cub_scooter', image_url: SEED_IMAGES.street, hidden: 0, sort_order: 4, profile: 'street1000' },
  { name: 'PCX 160', segment_slug: 'cub_scooter', image_url: SEED_IMAGES.scooter, hidden: 0, sort_order: 5, profile: 'scooter' },
  { name: 'ADV 160', segment_slug: 'street_trail', image_url: SEED_IMAGES.trail, hidden: 0, sort_order: 6, profile: 'scooter' },
  { name: 'NXR Bros 160', segment_slug: 'street_trail', image_url: SEED_IMAGES.trail, hidden: 0, sort_order: 7, profile: 'street1000' },
  { name: 'XRE 190', segment_slug: 'street_trail', image_url: SEED_IMAGES.trail, hidden: 0, sort_order: 8, profile: 'trail190' },
  { name: 'CB 300F Twister', segment_slug: 'cub_scooter', image_url: SEED_IMAGES.naked, hidden: 0, sort_order: 9, profile: 'trail300' },
  { name: 'Sahara 300', segment_slug: 'street_trail', image_url: SEED_IMAGES.trail, hidden: 0, sort_order: 10, profile: 'trail300' },
  { name: 'XR 300L Tornado', segment_slug: 'street_trail', image_url: SEED_IMAGES.trail, hidden: 0, sort_order: 11, profile: 'trail300' },
  { name: 'CB 500X', segment_slug: 'street_trail', image_url: SEED_IMAGES.touring, hidden: 0, sort_order: 12, profile: 'mid500' },
  { name: 'CB Hornet 500', segment_slug: 'cub_scooter', image_url: SEED_IMAGES.naked, hidden: 0, sort_order: 13, profile: 'mid500' },
  { name: 'NX 500', segment_slug: 'street_trail', image_url: SEED_IMAGES.touring, hidden: 0, sort_order: 14, profile: 'mid500' },
  { name: 'CB 650R', segment_slug: 'cub_scooter', image_url: SEED_IMAGES.naked, hidden: 0, sort_order: 15, profile: 'sport650' },
  { name: 'CB Hornet 750', segment_slug: 'cub_scooter', image_url: SEED_IMAGES.naked, hidden: 0, sort_order: 16, profile: 'twin750' },
  { name: 'NC 750X', segment_slug: 'street_trail', image_url: SEED_IMAGES.touring, hidden: 0, sort_order: 17, profile: 'twin750' },
  { name: 'NC 750X DCT', segment_slug: 'street_trail', image_url: SEED_IMAGES.touring, hidden: 0, sort_order: 18, profile: 'twin750dct' },
  { name: 'XL 750 Transalp', segment_slug: 'street_trail', image_url: SEED_IMAGES.touring, hidden: 0, sort_order: 19, profile: 'twin750' },
  { name: 'CB Hornet 1000', segment_slug: 'cub_scooter', image_url: SEED_IMAGES.naked, hidden: 0, sort_order: 20, profile: 'hornet1000' },
  { name: 'CRF 1100 Africa Twin', segment_slug: 'street_trail', image_url: SEED_IMAGES.touring, hidden: 0, sort_order: 21, profile: 'africa' },
  { name: 'CRF 1100 Africa Twin DCT', segment_slug: 'street_trail', image_url: SEED_IMAGES.touring, hidden: 0, sort_order: 22, profile: 'africadct' },
  { name: 'CRF', segment_slug: 'off_road', image_url: SEED_IMAGES.offroad, hidden: 1, sort_order: 23, profile: 'offroad' },
  { name: 'TRX', segment_slug: 'off_road', image_url: SEED_IMAGES.offroad, hidden: 1, sort_order: 24, profile: 'offroad' },
] as const;

export function normalizeCanonicalPartCode(code: string): string {
  return String(code || '')
    .trim()
    .toUpperCase()
    .replace(/[-\s]+/g, '');
}

export function normalizeModelCatalogKey(modelName: string): string {
  const clean = String(modelName || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();

  if (clean.includes('pop 110')) return 'pop110i';
  if (clean.includes('biz 125')) return 'biz125';
  if (clean.includes('elite 125')) return 'elite125';
  if (clean.includes('pcx 160')) return 'pcx160';
  if (clean.includes('adv 160')) return 'adv160';
  if (clean.includes('bros 160') || clean.includes('nxr 160')) return 'nxrbros160';
  if (clean.includes('cg 160')) return 'cg160';
  if (clean.includes('xre 190')) return 'xre190';
  if (clean.includes('300f') || clean.includes('twister')) return 'cb300ftwister';
  if (clean.includes('sahara 300')) return 'sahara300';
  if (clean.includes('tornado') || clean.includes('xr 300l')) return 'xr300ltornado';
  if (clean.includes('cb 500x')) return 'cb500x';
  if (clean.includes('hornet 500') || clean.includes('cb 500 hornet')) return 'cbhornet500';
  if (clean.includes('nx 500')) return 'nx500';
  return '';
}

export const DEFAULT_TMO_BY_MODEL_KEY: Record<string, number[]> = {
  pop110i: [0.5, 0.8, 2.8, 0.7, 3.7, 0.6, 2.9],
  biz125: [0.6, 2.0, 2.7, 1.8, 2.7, 1.5, 2.9],
  elite125: [1.3, 2.9, 2.8, 3.3, 3.2, 2.3, 3.8],
  pcx160: [0.2, 2.8, 3.4, 2.2, 3.4, 2.1, 3.5],
  adv160: [0.4, 2.8, 3.8, 2.9, 3.8, 2.8, 3.9],
  cg160: [0.4, 1.3, 1.8, 1.2, 1.8, 1.1, 2.0],
  nxrbros160: [0.5, 2.3, 2.5, 2.3, 2.5, 1.9, 2.9],
  xre190: [0.5, 2.3, 2.5, 2.3, 2.5, 1.9, 2.9],
  cb300ftwister: [0.2, 0.3, 3.1, 0.4, 3.4, 0.3, 3.2],
  sahara300: [0.4, 0.6, 3.6, 0.6, 3.9, 0.5, 3.7],
  xr300ltornado: [0.4, 0.6, 3.2, 0.6, 3.5, 0.5, 3.3],
  cb500x: [0.4, 0.2, 1.8, 1.0, 4.7, 0.7, 2.2],
  cbhornet500: [0.3, 0.2, 1.5, 0.5, 3.8, 0.2, 1.6],
  nx500: [0.3, 0.2, 1.7, 0.5, 4.2, 0.2, 1.8],
};

export function getDefaultTmoByModelName(modelName: string): number[] | null {
  const key = normalizeModelCatalogKey(modelName);
  if (key && DEFAULT_TMO_BY_MODEL_KEY[key]) {
    return [...DEFAULT_TMO_BY_MODEL_KEY[key]];
  }
  const tpl = UPCOMING_APRIL_2026_MODEL_TEMPLATES.find(
    (item) =>
      item.name.trim().toLowerCase() === modelName.trim().toLowerCase() ||
      item.key.trim().toLowerCase() === modelName.trim().toLowerCase()
  );
  return tpl ? [...tpl.tmo_by_revision] : null;
}

export function getOfficialRevisionPartsByModelName(
  modelName: string,
  revisionNumber: number
): Array<{ part_code: string; quantity: number }> {
  const key = normalizeModelCatalogKey(modelName);
  const rev = Math.min(7, Math.max(1, Math.round(revisionNumber)));

  switch (key) {
    case 'pop110i': {
      if (rev === 1) return [{ part_code: '90401KRMR20', quantity: 1 }];
      if (rev === 2 || rev === 6) {
        return [
          { part_code: '90401KRMR20', quantity: 1 },
          { part_code: '12365-K1M-T00', quantity: 1 },
          { part_code: '12375-K1M-T00', quantity: 1 },
          { part_code: '91356-KWV-000', quantity: 1 },
          { part_code: '91303-KRM-840', quantity: 1 },
        ];
      }
      if (rev === 3 || rev === 5) {
        return [{ part_code: '0123BK62305', quantity: 1 }];
      }
      if (rev === 4) {
        return [
          { part_code: '90401KRMR20', quantity: 1 },
          { part_code: '12365-K1M-T00', quantity: 1 },
          { part_code: '12375-K1M-T00', quantity: 1 },
          { part_code: '91356-KWV-000', quantity: 1 },
          { part_code: '91303-KRM-840', quantity: 1 },
          { part_code: '17211-KWG-B00', quantity: 1 },
        ];
      }
      // rev 7
      return [
        { part_code: '90401KRMR20', quantity: 1 },
        { part_code: '12365-K1M-T00', quantity: 1 },
        { part_code: '12375-K1M-T00', quantity: 1 },
        { part_code: '91356-KWV-000', quantity: 1 },
        { part_code: '91303-KRM-840', quantity: 1 },
        { part_code: '31916KRM841', quantity: 1 },
        { part_code: '17211-KWG-B00', quantity: 1 },
        { part_code: '11394-K1M-T01', quantity: 1 },
        { part_code: '15439-K09-C51', quantity: 1 },
      ];
    }

    case 'biz125': {
      if (rev === 1) return [{ part_code: '90401KRMR20', quantity: 1 }];
      if (rev === 2 || rev === 6) {
        return [
          { part_code: '90401KRMR20', quantity: 1 },
          { part_code: '12391-K1H-B51', quantity: 1 },
          { part_code: '91303-KRM-840', quantity: 1 },
        ];
      }
      if (rev === 3 || rev === 5) {
        return [
          { part_code: '90401KRMR20', quantity: 1 },
          { part_code: '0123BK1H305', quantity: 1 },
        ];
      }
      if (rev === 4) {
        return [
          { part_code: '90401KRMR20', quantity: 1 },
          { part_code: '12391-K1H-B51', quantity: 1 },
          { part_code: '91303-KRM-840', quantity: 1 },
          { part_code: '17220-K1H-B50', quantity: 1 },
        ];
      }
      // rev 7
      return [
        { part_code: '90401KRMR20', quantity: 1 },
        { part_code: '12391-K1H-B51', quantity: 1 },
        { part_code: '91303-KRM-840', quantity: 1 },
        { part_code: '31917-KPH-901', quantity: 1 },
        { part_code: '17220-K1H-B50', quantity: 1 },
        { part_code: '18291-GE2-920', quantity: 1 },
        { part_code: '11394-K1H-B51', quantity: 1 },
        { part_code: '15439-K09-C51', quantity: 1 },
      ];
    }

    case 'elite125': {
      if (rev === 1) return [{ part_code: '90401-KWP-F00', quantity: 1 }];
      const baseElite = [
        { part_code: '90401-KWP-F00', quantity: 1 },
        { part_code: '12391-K0L-D01', quantity: 1 },
        { part_code: '90543-MV9-670', quantity: 2 },
      ];
      if (rev === 2 || rev === 6) return baseElite;
      if (rev === 3) return [...baseElite, { part_code: '31918-K0L-D01', quantity: 1 }];
      if (rev === 4) return [...baseElite, { part_code: '17210-K1J-D00', quantity: 1 }];
      if (rev === 5) {
        return [
          ...baseElite,
          { part_code: '31918-K0L-D01', quantity: 1 },
          { part_code: '23100-K0L-DK1', quantity: 1 },
        ];
      }
      return [
        ...baseElite,
        { part_code: '31918-K0L-D01', quantity: 1 },
        { part_code: '17210-K1J-D00', quantity: 1 },
      ];
    }

    case 'pcx160':
    case 'adv160': {
      const leftCoverCode = key === 'pcx160' ? '11395-K1N-V01' : '11395-K1Z-J11';
      if (rev === 1) return [{ part_code: '90401-KWP-F00', quantity: 1 }];
      if (rev === 2 || rev === 6) {
        return [
          { part_code: '90401-KWP-F00', quantity: 1 },
          { part_code: '12391-K0R-V01', quantity: 1 },
        ];
      }
      if (rev === 3) {
        return [
          { part_code: '90401-KWP-F00', quantity: 1 },
          { part_code: '0904BK0R305', quantity: 1 },
        ];
      }
      if (rev === 4) {
        return [
          { part_code: '90401-KWP-F00', quantity: 1 },
          { part_code: '12391-K0R-V01', quantity: 1 },
          { part_code: '17210-K1Z-T00', quantity: 1 },
        ];
      }
      if (rev === 5) {
        return [
          { part_code: '90401-KWP-F00', quantity: 1 },
          { part_code: '12391-K0R-V01', quantity: 1 },
          { part_code: '31917-K0R-V01', quantity: 1 },
          { part_code: '23100-K1Z-J11', quantity: 1 },
          { part_code: leftCoverCode, quantity: 1 },
        ];
      }
      // rev 7
      return [
        { part_code: '90401-KWP-F00', quantity: 1 },
        { part_code: '12391-K0R-V01', quantity: 1 },
        { part_code: '31917-K0R-V01', quantity: 1 },
        { part_code: '17210-K1Z-T00', quantity: 1 },
        { part_code: leftCoverCode, quantity: 1 },
      ];
    }

    case 'cg160':
    case 'nxrbros160':
    case 'xre190': {
      const airFilter = key === 'xre190' ? '17211-K1S-900' : '17211KVSF00';
      if (rev === 1) return [{ part_code: '90401KRMR20', quantity: 1 }];
      if (rev === 2 || rev === 6) return [{ part_code: '0123BKRE305', quantity: 1 }];
      if (rev === 3 || rev === 5) {
        return key === 'cg160'
          ? [
              { part_code: '0123DKRE305', quantity: 1 },
              { part_code: '18291-MN5-650', quantity: 1 },
            ]
          : [{ part_code: '0123DKRE305', quantity: 1 }];
      }
      if (rev === 4) {
        return [
          { part_code: '0123BKRE305', quantity: 1 },
          { part_code: airFilter, quantity: 1 },
        ];
      }
      // rev 7
      const rev7 = [
        { part_code: '90401KRMR20', quantity: 1 },
        { part_code: '12391-K1S-900', quantity: 1 },
        { part_code: '12395-KRE-G00', quantity: 1 },
        { part_code: '91303-KRM-840', quantity: 1 },
        { part_code: '91305-KRM-840', quantity: 1 },
        { part_code: '31916KRM841', quantity: 1 },
        { part_code: airFilter, quantity: 1 },
        { part_code: '15459-K70-630', quantity: 1 },
        { part_code: '11393-KVS-M21', quantity: 1 },
      ];
      if (key === 'cg160') rev7.push({ part_code: '18291-MN5-650', quantity: 1 });
      return rev7;
    }

    case 'cb300ftwister':
    case 'sahara300':
    case 'xr300ltornado': {
      const fuelFilter = key === 'xr300ltornado' ? '16910-KWT-305' : '16910-KVK-B22';
      const airFilter = key === 'xr300ltornado' ? '17211-K3H-B00' : '17211-K2K-D00';
      if (rev === 1) {
        return [
          { part_code: '15412HM5A10', quantity: 1 },
          { part_code: '91302-KPF-960', quantity: 1 },
          { part_code: '90401KRMR20', quantity: 1 },
        ];
      }
      if (rev === 2 || rev === 6) return [{ part_code: '90401KRMR20', quantity: 1 }];
      if (rev === 3 || rev === 5) {
        if (key === 'cb300ftwister') return [{ part_code: '0904BK2K305', quantity: 1 }];
        return [
          { part_code: '15412HM5A10', quantity: 1 },
          { part_code: '91302-KPF-960', quantity: 1 },
          { part_code: '90401KRMR20', quantity: 1 },
          { part_code: fuelFilter, quantity: 1 },
          { part_code: '12391-K2K-D00', quantity: 1 },
          { part_code: '90543-MV9-670', quantity: 2 },
        ];
      }
      if (rev === 4) {
        return [
          { part_code: '90401KRMR20', quantity: 1 },
          { part_code: airFilter, quantity: 1 },
        ];
      }
      // rev 7
      return [
        { part_code: '15412HM5A10', quantity: 1 },
        { part_code: '91302-KPF-960', quantity: 1 },
        { part_code: '90401KRMR20', quantity: 1 },
        { part_code: fuelFilter, quantity: 1 },
        { part_code: '12391-K2K-D00', quantity: 1 },
        { part_code: '90543-MV9-670', quantity: 2 },
        { part_code: airFilter, quantity: 1 },
      ];
    }

    case 'cb500x':
    case 'cbhornet500':
    case 'nx500': {
      const oilFilter = key === 'cb500x' ? '15410MFJD01' : '15410-MFJ-D02';
      if (rev === 1) {
        return [
          { part_code: oilFilter, quantity: 1 },
          { part_code: '90401KRMR20', quantity: 1 },
        ];
      }
      if (rev === 2 || rev === 6) return [];
      if (rev === 3) return [{ part_code: '90401KRMR20', quantity: 1 }];
      if (rev === 4) return [{ part_code: '17211-MKP-J00', quantity: 1 }];
      if (rev === 5) {
        return [
          { part_code: oilFilter, quantity: 1 },
          { part_code: '31916KRM841', quantity: 2 },
          { part_code: '12391-MGZ-J00', quantity: 1 },
          { part_code: '90543-MV9-670', quantity: 4 },
          { part_code: '90401KRMR20', quantity: 1 },
        ];
      }
      // rev 7
      return [
        { part_code: '17211-MKP-J00', quantity: 1 },
        { part_code: '90401KRMR20', quantity: 1 },
      ];
    }

    default:
      return [];
  }
}

export interface UpcomingModelTemplate {
  key: string;
  name: string;
  segment_slug: string;
  image_url: string;
  modelo_3d_url?: string;
  imagens_360?: string[];
  oil_liters: number;
  oil_sale_mode: 'FRACIONADO' | 'LITRO';
  tmo_by_revision: number[];
  notes: string;
}

export const UPCOMING_APRIL_2026_MODEL_TEMPLATES: UpcomingModelTemplate[] = [
  {
    key: 'pop_110i_es_2027',
    name: 'POP 110i ES (2027)',
    segment_slug: 'cub_scooter',
    image_url: SEED_IMAGES.cub,
    oil_liters: 0.8,
    oil_sale_mode: 'FRACIONADO',
    tmo_by_revision: [0.5, 0.8, 2.8, 0.7, 3.7, 0.6, 2.9],
    notes: 'Manual Abril/2026 — base mecânica POP 110i ES',
  },
  {
    key: 'forza_350_2022_2024',
    name: 'FORZA 350 (2022~2024)',
    segment_slug: 'cub_scooter',
    image_url: SEED_IMAGES.scooter,
    oil_liters: 1.5,
    oil_sale_mode: 'LITRO',
    tmo_by_revision: [0.5, 1.5, 3.2, 2.0, 3.8, 1.5, 3.2],
    notes: 'Manual Abril/2026 — Scooter média cilindrada',
  },
  {
    key: 'cb_500f_2020_2024',
    name: 'CB 500F (2020~2024)',
    segment_slug: 'cub_scooter',
    image_url: SEED_IMAGES.naked,
    oil_liters: 2.7,
    oil_sale_mode: 'FRACIONADO',
    tmo_by_revision: [0.3, 0.2, 1.5, 0.5, 3.8, 0.2, 1.6],
    notes: 'Manual Abril/2026 — Linha 500 Naked',
  },
  {
    key: 'cbr_650r_2020_2024',
    name: 'CBR 650R (2020~2024)',
    segment_slug: 'cub_scooter',
    image_url: SEED_IMAGES.naked,
    oil_liters: 3.0,
    oil_sale_mode: 'FRACIONADO',
    tmo_by_revision: [0.4, 0.4, 2.2, 0.8, 4.2, 0.4, 2.4],
    notes: 'Manual Abril/2026 — Sport 4 cilindros 650cc',
  },
  {
    key: 'cbr_1000_rr_r_fireblade_sp',
    name: 'CBR 1000 RR-R Fireblade SP',
    segment_slug: 'cub_scooter',
    image_url: SEED_IMAGES.naked,
    oil_liters: 3.5,
    oil_sale_mode: 'FRACIONADO',
    tmo_by_revision: [0.6, 0.6, 2.8, 1.2, 4.8, 0.6, 3.0],
    notes: 'Manual Abril/2026 — Superbike 1000cc',
  },
  {
    key: 'gl1800da_gold_wing_2019_2025',
    name: 'GL1800DA Gold Wing (2019~2025)',
    segment_slug: 'street_trail',
    image_url: SEED_IMAGES.touring,
    oil_liters: 4.4,
    oil_sale_mode: 'FRACIONADO',
    tmo_by_revision: [0.8, 0.8, 3.5, 1.6, 5.5, 0.8, 3.6],
    notes: 'Manual Abril/2026 — Touring 1800cc DCT',
  },
];

export function buildRevisionPartsForProfile(profile: string, revisionNumber: number): Array<{ part_code: string; quantity: number }> {
  const isEvenOrHigher = revisionNumber >= 2;
  const items: Array<{ part_code: string; quantity: number }> = [];

  switch (profile) {
    case 'cub800':
      items.push({ part_code: '08233M99200', quantity: 800 });
      items.push({ part_code: '90401KRMR20', quantity: 1 });
      if (isEvenOrHigher) items.push({ part_code: '1000 000', quantity: 1 });
      items.push({ part_code: '06155LUB015', quantity: 1 });
      items.push({ part_code: '1000 040 100', quantity: 1 });
      break;
    case 'scooter':
      items.push({ part_code: '082332MB024', quantity: 1 });
      items.push({ part_code: '90401KRMR20', quantity: 1 });
      if (isEvenOrHigher) items.push({ part_code: '1000 000', quantity: 1 });
      items.push({ part_code: '1000 040 100', quantity: 1 });
      break;
    case 'street1000':
      items.push({ part_code: '08233M99200', quantity: 1000 });
      items.push({ part_code: '90401KRMR20', quantity: 1 });
      if (isEvenOrHigher) items.push({ part_code: '1000 000', quantity: 1 });
      items.push({ part_code: '06155LUB015', quantity: 1 });
      items.push({ part_code: '1000 040 100', quantity: 1 });
      break;
    case 'trail190':
      items.push({ part_code: '08233M99200', quantity: 1000 });
      items.push({ part_code: '90401KRMR20', quantity: 1 });
      items.push({ part_code: '91302PA9003', quantity: 1 });
      if (isEvenOrHigher) items.push({ part_code: '1000 000', quantity: 1 });
      items.push({ part_code: '06155LUB015', quantity: 1 });
      items.push({ part_code: '1000 040 100', quantity: 1 });
      break;
    case 'trail300':
      items.push({ part_code: '08233M99200', quantity: 1500 });
      items.push({ part_code: '90401KRMR20', quantity: 1 });
      items.push({ part_code: '15412HM5A10', quantity: 1 });
      items.push({ part_code: '91302KF0003', quantity: 1 });
      if (isEvenOrHigher) items.push({ part_code: '1000 000', quantity: 1 });
      items.push({ part_code: '06155LUB015', quantity: 1 });
      items.push({ part_code: '1000 040 100', quantity: 1 });
      break;
    case 'mid500':
      items.push({ part_code: '08233M99200', quantity: 2700 });
      items.push({ part_code: '90401KRMR20', quantity: 1 });
      items.push({ part_code: '15410MFJD01', quantity: 1 });
      if (isEvenOrHigher) items.push({ part_code: '1000 000', quantity: 1 });
      items.push({ part_code: '06155LUB015', quantity: 1 });
      items.push({ part_code: '1000 040 100', quantity: 1 });
      break;
    case 'sport650':
      items.push({ part_code: '08233M99200', quantity: 3000 });
      items.push({ part_code: '90401KRMR20', quantity: 1 });
      items.push({ part_code: '15410MFJD01', quantity: 1 });
      if (isEvenOrHigher) items.push({ part_code: '1000 000', quantity: 1 });
      items.push({ part_code: '06155LUB015', quantity: 1 });
      items.push({ part_code: '1000 040 100', quantity: 1 });
      break;
    case 'twin750':
      items.push({ part_code: '08233M99200', quantity: 3400 });
      items.push({ part_code: '90401KRMR20', quantity: 1 });
      items.push({ part_code: '15410MFJD01', quantity: 1 });
      if (isEvenOrHigher) items.push({ part_code: '1000 000', quantity: 1 });
      items.push({ part_code: '06155LUB015', quantity: 1 });
      items.push({ part_code: '1000 040 100', quantity: 1 });
      break;
    case 'twin750dct':
      items.push({ part_code: '08233M99200', quantity: 3600 });
      items.push({ part_code: '90401KRMR20', quantity: 1 });
      items.push({ part_code: '15410MFJD01', quantity: 1 });
      items.push({ part_code: '15412MGSD21', quantity: 1 });
      if (isEvenOrHigher) items.push({ part_code: '1000 000', quantity: 1 });
      items.push({ part_code: '06155LUB015', quantity: 1 });
      items.push({ part_code: '1000 040 100', quantity: 1 });
      break;
    case 'hornet1000':
      items.push({ part_code: '08233M99200', quantity: 3500 });
      items.push({ part_code: '90401KRMR20', quantity: 1 });
      items.push({ part_code: '15410MFJD01', quantity: 1 });
      if (isEvenOrHigher) items.push({ part_code: '1000 000', quantity: 1 });
      items.push({ part_code: '06155LUB015', quantity: 1 });
      items.push({ part_code: '1000 040 100', quantity: 1 });
      break;
    case 'africa':
      items.push({ part_code: '082342MAK1LD1', quantity: 1 });
      items.push({ part_code: '90401KRMR20', quantity: 2 });
      items.push({ part_code: '15410MFJD01', quantity: 1 });
      if (isEvenOrHigher) items.push({ part_code: '1000 000', quantity: 1 });
      items.push({ part_code: '06155LUB015', quantity: 1 });
      items.push({ part_code: '1000 040 100', quantity: 1 });
      break;
    case 'africadct':
      items.push({ part_code: '082342MAK1LD1', quantity: 1 });
      items.push({ part_code: '90401KRMR20', quantity: 2 });
      items.push({ part_code: '15410MFJD01', quantity: 1 });
      items.push({ part_code: '15412MGSD21', quantity: 1 });
      if (isEvenOrHigher) items.push({ part_code: '1000 000', quantity: 1 });
      items.push({ part_code: '06155LUB015', quantity: 1 });
      items.push({ part_code: '1000 040 100', quantity: 1 });
      break;
    case 'offroad':
    default:
      break;
  }

  return items;
}

export const INITIAL_FAQS = [
  {
    question: 'Quando devo fazer a primeira revisão?',
    answer: 'A 1ª revisão programada deve ser realizada ao atingir 1.000 km rodados ou 6 meses após a data da compra da motocicleta (o que ocorrer primeiro), garantindo a preservação da garantia Honda.',
  },
  {
    question: 'Existe tolerância de quilometragem ou de data?',
    answer: 'Sim. Conforme o manual do proprietário de cada modelo, há uma tolerância padrão de ±10% na quilometragem (por exemplo, entre 900 km e 1.100 km na 1ª revisão). Consulte sempre os prazos específicos do seu manual.',
  },
  {
    question: 'Posso fazer a revisão em outra oficina?',
    answer: 'Para manter a garantia de fábrica da sua Honda válida, todas as revisões periódicas obrigatórias devem ser realizadas exclusivamente em uma concessionária autorizada Honda, como a Rodaleve.',
  },
  {
    question: 'Perco a garantia se atrasar uma revisão?',
    answer: 'Realizar a revisão fora do prazo ou acima da tolerância prevista no manual do proprietário pode acarretar a perda da garantia contratual. Recomendamos acompanhar o odômetro e as datas regularmente.',
  },
  {
    question: 'Qual o prazo da garantia da minha moto?',
    answer: 'A garantia padrão Honda é de 3 anos sem limite de quilometragem para a maioria dos modelos de rua e alta cilindrada, condicionada ao cumprimento integral do plano de manutenção periódica na rede autorizada.',
  },
  {
    question: 'A revisão é gratuita?',
    answer: 'Na 1ª e na 2ª revisão, a mão de obra é gratuita (custeada pela Honda), sendo cobrado do cliente apenas o valor das peças e insumos substituídos. A partir da 3ª revisão, aplicam-se os valores de peças e mão de obra.',
  },
  {
    question: 'Quanto custa a revisão da minha moto?',
    answer: 'Você pode consultar nesta página os valores estimados de peças genuínas e insumos para cada modelo e faixa de revisão, incluindo opções com e sem itens opcionais de limpeza e proteção.',
  },
  {
    question: 'O que é feito na revisão?',
    answer: 'Nossa oficina autorizada executa todos os itens do checklist oficial Honda: troca de óleo e filtros, reaperto geral de parafusos, verificação e lubrificação da transmissão, freios, suspensão, sistema elétrico e diagnóstico eletrônico.',
  },
  {
    question: 'Por que o óleo e as peças variam de um modelo para outro?',
    answer: 'Cada motorização possui especificações técnicas próprias de capacidade de óleo (em ml ou litros), tipo de filtro de óleo (tela, cartucho ou embreagem DCT) e anéis de vedação específicos do projeto Honda.',
  },
  {
    question: 'Como agendo a revisão?',
    answer: 'O agendamento pode ser feito diretamente pelo nosso WhatsApp (77) 2888-0003 ou telefone da unidade. O agendamento prévio se aplica a partir da 3ª revisão; a 1ª e a 2ª revisão são atendidas por ordem de chegada.',
  },
  {
    question: 'Preciso levar o manual ou o certificado de garantia?',
    answer: 'Sim, recomendamos trazer o Manual do Proprietário com o Certificado de Garantia para registro oficial da revisão, além do documento da motocicleta.',
  },
  {
    question: 'Posso passar na loja sem agendar?',
    answer: 'Sim! A 1ª e a 2ª revisão são realizadas por ordem de chegada durante nosso horário comercial. Para revisões a partir da 3ª ou serviços específicos, recomendamos agendar pelo WhatsApp.',
  },
  {
    question: 'Qual o horário de atendimento?',
    answer: 'Atendemos de segunda a sexta-feira das 07h30 às 18h00, e aos sábados das 07h30 às 12h00, nas unidades de Vitória da Conquista e Guanambi.',
  },
];

export const INITIAL_UNITS = [
  {
    id: 'vitoria-da-conquista',
    name: 'Rodaleve Honda – Vitória da Conquista',
    cnpj: '13.681.912/0001-25',
    phone: '(77) 3427-8000',
    whatsapp: '(77) 2888-0003',
    hours: 'Mo-Fr 07:30-18:00, Sa 07:30-12:00',
    gmb_url:
      'https://www.google.com/maps/search/?api=1&query=Rodaleve%20Honda%2C%20Av.%20Pres.%20Dutra%2C%202879%20-%20Centro%2C%20Vit%C3%B3ria%20da%20Conquista%20-%20BA%2C%2045065-075',
    street: 'Av. Pres. Dutra',
    number: '2879',
    neighborhood: 'Centro',
    city: 'Vitória da Conquista',
    state: 'BA',
    zip: '45065-075',
    rating: 4.8,
    lat: -14.8655,
    lng: -40.8385,
  },
  {
    id: 'guanambi',
    name: 'Rodaleve Guanambi',
    cnpj: '13.681.912/0002-06',
    phone: '(77) 3451-8000',
    whatsapp: '(77) 2888-0003',
    hours: 'Mo-Fr 07:30-18:00, Sa 07:30-12:00',
    gmb_url: 'https://www.google.com/maps/search/?api=1&query=Av.+Santos+Dumont,+1837+-+Aeroporto+Velho,+Guanambi+-+BA,+46430-000',
    street: 'Av. Santos Dumont',
    number: '1837',
    neighborhood: 'Aeroporto Velho',
    city: 'Guanambi',
    state: 'BA',
    zip: '46430-000',
    rating: 4.8,
    lat: -14.2156,
    lng: -42.7758,
  },
];

export const INITIAL_SEO_SETTINGS = {
  favicon_url: '',
  logo_url: '',
  logo_alt: 'Rodaleve Honda – Concessionária Autorizada',
  short_name: 'Rodaleve',
  gestor_logo_url: '/rodaleve-gestor-logo.svg',
  gestor_title: 'Gestor Rodaleve',
  gestor_subtitle: 'Tabela de manutenção e revisões',
  meta_title: 'Rodaleve Honda – Tabela de Manutenção e Revisões',
  meta_description: 'Consulte peças genuínas e valores estimados por modelo de cada revisão programada Honda na concessionária autorizada Rodaleve.',
  meta_keywords: 'revisão honda, tabela de revisão honda, rodaleve honda, vitória da conquista, guanambi, manutenção moto honda',
  author_brand: 'Rodaleve Honda',
  canonical_url: 'https://oficinarodaleve.ai.studio',
  domain_config: {
    custom_domain: '',
    domain_type: 'subdomain' as const,
    enabled: false,
  },
  og_same_title: true,
  og_title: 'Rodaleve Honda – Tabela de Manutenção e Revisões',
  og_same_description: true,
  og_description: 'Consulte peças genuínas e valores estimados por modelo de cada revisão programada Honda na concessionária autorizada Rodaleve.',
  og_image: SEED_IMAGES.ogBanner,
  og_type: 'website' as const,
  twitter_card: 'summary_large_image' as const,
  business_type: 'MotorcycleDealer',
  company_name: 'Rodaleve Honda',
  instagram_url: 'https://instagram.com/rodalevehonda',
  youtube_url: 'https://youtube.com/@rodalevehonda',
  facebook_url: 'https://www.facebook.com/concessionariarodaleve/',
  robots_policy: 'index, follow' as const,
  robots_txt: `User-agent: *\nAllow: /\nDisallow: /gestor\n\nSitemap: https://oficinarodaleve.ai.studio/sitemap.xml`,
  sitemap_xml: `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n  <url>\n    <loc>https://oficinarodaleve.ai.studio/</loc>\n    <changefreq>weekly</changefreq>\n    <priority>1.0</priority>\n  </url>\n</urlset>`,
  head_scripts: '',
  body_scripts: '',
  meta_pixel: {
    enabled: false,
    pixel_id: '',
    events: {
      page_view: true,
      view_content: true,
      lead_contact: true,
    },
    custom_code: '',
  },
  google_tag: {
    enabled: false,
    ga4_id: '',
    ads_id: '',
    conversion_label: '',
    events: {
      page_view: true,
      view_content: true,
      lead_contact: true,
    },
    custom_code: '',
  },
  tiktok_pixel: {
    enabled: false,
    pixel_id: '',
    events: {
      page_view: true,
      view_content: true,
      lead_contact: true,
    },
    custom_code: '',
  },
  units: INITIAL_UNITS,
};
