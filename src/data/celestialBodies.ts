import type { PlacedFeature, SystemFeatureId } from './systemFeatures.ts';
/**
 * celestialBodies.ts — 철거 대상 천체 대장 (10개 우주 등급, 42개 절차적 템플릿)
 *
 * 좌표·반지름 규약
 * - 격자는 gridSize³, 인덱스 0..gridSize-1. 격자 중심 c = (gridSize-1)/2.
 * - `radiusFrac` 은 c 에 대한 비율이다. 실제 반지름(복셀) R = radiusFrac × c.
 * - 층(LayerDef)의 rMin/rMax 는 R 로 정규화한 값(0 = 중심, 1 = 표면)이다.
 *
 * 밸런스 손잡이 (템플릿마다 하나씩)
 * - hpScale      : 복셀 체력 = 재질 내구도 × hpScale
 * - valueScale   : 복셀 매각가 = 재질 basePrice × valueScale
 * - siteCostMult : 현장 물가 지수. 소모품(폭탄·로봇·냉각기 등) 설치비에 곱해진다.
 * - reheatRate   : 재가열 계수(1/s). dT/dt = -냉각량 + reheatRate × (ambientTempK - T)
 *
 * initialTempK 는 "행정 평균 온도"다. 실제 천체는 깊이에 따라 온도가 수천 배 달라지지만
 * 온도계가 하나뿐인 관계로 하나의 숫자로 처리한다. 예산 문제다.
 */

import type { CosmicShapeId } from './cosmicShapes.ts';
import type { MaterialId } from './materials.ts';
import type { AlienTraitId } from './aliens.ts';

export type CosmicTier = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10;

export type BodyArchetype =
  | 'asteroid'
  | 'comet'
  | 'desert_planet'
  | 'ocean_world'
  | 'lava_planet'
  | 'methane_moon'
  | 'ice_giant'
  | 'gas_giant'
  | 'star'
  | 'star_system'
  | 'galaxy_spiral'
  | 'galaxy_ring'
  | 'galaxy_elliptical'
  | 'cluster'
  | 'filament'
  | 'shell_anomaly';

export interface MaterialWeight {
  material: MaterialId;
  /** 상대 가중치. 합이 100일 필요는 없다. */
  weight: number;
}

export interface LayerDef {
  id: string;
  nameKo: string;
  /** 정규화 반지름 구간 [rMin, rMax). 1 = 표면 */
  rMin: number;
  rMax: number;
  materials: MaterialWeight[];
  /** 0 = 복셀마다 독립 추첨, 1 = 큰 덩어리(저주파 3D 노이즈)로 뭉침 */
  patchiness: number;
}

export interface VeinDef {
  material: MaterialId;
  /** 광맥 개수 [최소, 최대] */
  count: [number, number];
  /** 광맥 길이(복셀) [최소, 최대] */
  length: [number, number];
  /** 광맥이 지나갈 수 있는 정규화 반지름 구간 */
  rMin: number;
  rMax: number;
}

export interface OceanDef {
  material: MaterialId;
  /** 표면적 대비 바다 비율 (0~1) */
  coverage: number;
  /** 바다 깊이(복셀) */
  depthVoxels: number;
  /** 'global' = 저지대 노이즈 기준, 'polar' = 양극 근처에만 */
  distribution: 'global' | 'polar';
}

export interface PolarCapDef {
  materials: MaterialWeight[];
  /** 이 위도(도) 이상을 극관으로 덮는다 */
  minLatitudeDeg: number;
  thicknessVoxels: number;
}

export interface AtmosphereDef {
  material: MaterialId;
  thicknessVoxels: number;
  /** 대기 껍질 복셀 중 실제로 채워지는 비율. 구름처럼 듬성듬성해야 표면이 보이고 클릭된다. */
  coverage: number;
}

export interface RingDef {
  /** 천체 반지름 R 대비 고리 안쪽/바깥쪽 반지름 */
  innerRadiusFrac: number;
  outerRadiusFrac: number;
  thicknessVoxels: number;
  /** 고리 영역 복셀이 채워지는 비율 */
  density: number;
  /** 적도면 대비 기울기 범위(도) */
  tiltDeg: [number, number];
  materials: MaterialWeight[];
}

export interface CityDef {
  blockMaterial: MaterialId;
  coreMaterial: MaterialId;
  /** 도시 군집 수 [최소, 최대] */
  clusters: [number, number];
  /** 군집당 건물 수 [최소, 최대] */
  towersPerCluster: [number, number];
  /** 건물 최대 높이(복셀). 표면에서 바깥쪽으로 자란다. */
  maxHeightVoxels: number;
  /** 군집마다 지하에 묻히는 기술 코어 수 */
  coresPerCluster: number;
}

export interface BandDef {
  /** 위도 띠 색상(밝은 대/어두운 띠 교대). 재질 색 위에 곱해지는 틴트. */
  tintHexes: string[];
  bandCount: number;
  /** 0~1. 띠 경계의 난류 정도 */
  turbulence: number;
  /** 대적점 같은 폭풍 소용돌이 개수 */
  stormSpots: [number, number];
}

export interface SingleBodyStructure {
  kind: 'single';
  /** potato = 노이즈로 찌그러진 덩어리, bilobed = 두 덩어리가 붙은 오리 모양, oblate = 자전으로 눌린 구 */
  shape: 'potato' | 'bilobed' | 'sphere' | 'oblate';
  radiusFrac: number;
  /** 0~1. 표면 요철(노이즈 변위) 세기 */
  lumpiness: number;
  /** oblate 일 때 극반지름/적도반지름 */
  polarRatio?: number;
  /** 구 부피 대비 실제로 채워지는 비율의 설계 목표 (potato/bilobed/oblate 보정용) */
  fillFactor: number;
  layers: LayerDef[];
  veins?: VeinDef[];
  ocean?: OceanDef;
  polarCaps?: PolarCapDef;
  atmosphere?: AtmosphereDef;
  rings?: RingDef;
  cities?: CityDef;
  bands?: BandDef;
  /** 충돌구 개수 [최소, 최대] */
  craters?: [number, number];
}

export interface SubBodyDef {
  id: string;
  nameKo: string;
  role: 'star' | 'planet';
  radiusVoxels: number;
  /** 격자 중심으로부터의 궤도 반지름(복셀). 주성은 0. */
  orbitRadiusVoxels: number;
  layers: LayerDef[];
  ocean?: OceanDef;
  atmosphere?: AtmosphereDef;
  rings?: RingDef;
  cities?: CityDef;
  /** true 면 지능형 외계인과 도시가 반드시 생성된다 */
  inhabited?: boolean;
  bands?: BandDef;
  photosphere?: [number, number, number];
  angle?: number;
  /** 이 천체가 생성될 확률 (1 = 항상) */
  spawnChance: number;
}

export interface StarSystemStructure {
  kind: 'star_system';
  fixedFeatures?: readonly SystemFeatureId[];
  bannedFeatures?: readonly SystemFeatureId[];
  megaCount: readonly number[];
  naturalCount: readonly number[];
  resolved?: true;
  features?: PlacedFeature[];
  /** 궤도면 기울기 범위(도). 디오라마를 살짝 기울여 입체감을 준다. */
  planeTiltDeg: [number, number];
  /** 행성끼리 최소 각거리(도). 겹침 방지. */
  minAngularSeparationDeg: number;
  star: SubBodyDef;
  planets: SubBodyDef[];
  belt: {
    nameKo: string;
    innerRadiusVoxels: number;
    outerRadiusVoxels: number;
    thicknessVoxels: number;
    /** 생성 목표 복셀 수 */
    targetVoxels: number;
    materials: MaterialWeight[];
  };
}

export interface GalaxyComponentDef {
  id: 'bulge' | 'arms' | 'disk' | 'ring' | 'ellipsoid' | 'halo_filaments' | 'globulars' | 'accretion_disk' | 'jet';
  nameKo: string;
  /** 생성기가 채워야 하는 목표 복셀 수 */
  targetVoxels: number;
  materials: MaterialWeight[];
}

export interface GalaxyStructure {
  kind: 'galaxy';
  shape: CosmicShapeId;
  shapeSize: number;
  morphology: 'spiral' | 'ring' | 'elliptical';
  /** 원반/타원체의 최대 반지름 (c 대비 비율) */
  radiusFrac: number;
  /** 원반 두께(복셀). 타원 은하는 사용하지 않는다. */
  diskThicknessVoxels: number;
  bulgeRadiusVoxels: number;
  /** 나선팔 개수 / 감긴 횟수 / 팔 폭 (spiral 전용) */
  armCount?: number;
  armWindingTurns?: number;
  armWidthVoxels?: number;
  /** 고리 안/밖 반지름 (ring 전용, 복셀) */
  ringInnerVoxels?: number;
  ringOuterVoxels?: number;
  /** 타원체 반축 비율 a:b:c (elliptical 전용, a = radiusFrac × c) */
  axisRatio?: [number, number, number];
  /** 중심 초대질량 블랙홀 반지름(복셀). 내부는 전부 event_horizon. */
  blackHoleRadiusVoxels: number;
  /** 원반면 기울기 범위(도) */
  tiltDeg: [number, number];
  components: GalaxyComponentDef[];
}

export interface ClusterStructure {
  kind: 'cluster';
  shape: CosmicShapeId;
  shapeSize: number;
  nodeCount: number;
  nodeRadiusRange: [number, number];
  spreadRadiusVoxels: number;
  haloMaterial?: MaterialId;
  haloCoverage: number;
  coreLayers: LayerDef[];
  outerLayers: LayerDef[];
  bridgeMaterial?: MaterialId;
  bridgeCount: number;
}

export interface FilamentStructure {
  kind: 'filament';
  shape: CosmicShapeId;
  shapeSize: number;
  strands: number;
  strandRadiusVoxels: number;
  junctionRadiusVoxels: number;
  coreLayers: LayerDef[];
  sheathLayers: LayerDef[];
  dustMaterial?: MaterialId;
  dustCoverage: number;
}

export interface ShellAnomalyStructure {
  kind: 'shell_anomaly';
  shape: CosmicShapeId;
  shapeSize: number;
  style: 'wormhole' | 'vacuum_bubble' | 'string_knot' | 'brane_pair' | 'archive_cube';
  outerRadiusFrac: number;
  shellThicknessVoxels: number;
  coreRadiusFrac: number;
  shellLayers: LayerDef[];
  coreLayers: LayerDef[];
  throatMaterial?: MaterialId;
  portalRingCount?: number;
}

export type ExpansionStructure = ClusterStructure | FilamentStructure | ShellAnomalyStructure;
export type BodyStructure = SingleBodyStructure | StarSystemStructure | GalaxyStructure | ExpansionStructure;

export interface CelestialBodyTemplate {
  /** Representative physical scale of this fictional survey target. */
  realMassKg: number;
  realRadiusKm: number;
  id: string;
  tier: CosmicTier;
  nameKo: string;
  nameEn: string;
  /** 분광형·분류 코드 (UI 배지) */
  spectralCode: string;
  archetype: BodyArchetype;
  gridSize: number;
  latticeScale?: number;
  initialTempK: number;
  ambientTempK: number;
  baseRewardCredits: number;
  licenseXp: number;
  unlockLicenseLevel: number;
  /** 외계 생명체가 서식할 확률 (0~1) */
  alienChance: number;
  allowedAlienTraits: AlienTraitId[];
  /** 서식 시 초기 개체 수 [최소, 최대] */
  alienCount: [number, number];
  hasCitiesChance: number;
  hasRingsChance: number;
  compositionSummaryKo: string;
  demolitionOrderReasonKo: string;
  /** 도감용 한 줄 소개 */
  blurbKo: string;
  structure: BodyStructure;
  /** 재질별 색 덮어쓰기 (예: 적색 왜성의 플라스마를 붉게) */
  paletteOverrides?: Partial<Record<MaterialId, { colorHex: string; emissiveHex?: string; frozenColorHex?: string }>>;
  // ── 밸런스 손잡이 ──
  hpScale: number;
  resourceScale: number;
  budget?: { durability: number; price: number; voxels: number };
  valueScale: number;
  siteCostMult: number;
  reheatRate: number;
  /** 설계 목표 철거 시간(초). 검증 스크립트가 이 값과 시뮬레이션 결과를 비교한다. */
  targetClearSec: number;
}

export interface CosmicTierInfo {
  tier: CosmicTier;
  nameKo: string;
  nameEn: string;
  unlockLicenseLevel: number;
  /** 복셀 한 칸이 나타내는 실제 크기 (도감용 허풍) */
  voxelScaleShortKo: string;
  voxelScaleKo: string;
  descKo: string;
  accentHex: string;
}

export const COSMIC_TIERS: readonly CosmicTierInfo[] = [
  {
    tier: 1,
    nameKo: '소행성대',
    nameEn: 'Asteroid Belt',
    unlockLicenseLevel: 1,
    voxelScaleShortKo: '1칸 = 약 20 m',
    voxelScaleKo: '소행성 표토와 암괴 단위. 곡괭이 자루 하나로도 체감이 됩니다.',
    descKo: '태양계가 짓다 만 행성의 건축 폐기물 적치장. 신입 철거원의 수습 현장이다.',
    accentHex: '#b9b3a8',
  },
  {
    tier: 2,
    nameKo: '암석 행성',
    nameEn: 'Terrestrial Planets',
    unlockLicenseLevel: 3,
    voxelScaleShortKo: '1칸 = 약 500 km',
    voxelScaleKo: '대륙 판과 맨틀 구획 단위. 지진계 바늘이 꺾이기 시작하는 체급입니다.',
    descKo: '지각, 맨틀, 핵을 갖춘 정식 행성. 일부는 주민이 딸려 있으나 철거 범위에 포함된다.',
    accentHex: '#4fb6e8',
  },
  {
    tier: 3,
    nameKo: '거대 가스/얼음 행성',
    nameEn: 'Gas & Ice Giants',
    unlockLicenseLevel: 5,
    voxelScaleShortKo: '1칸 = 약 3,000 km',
    voxelScaleKo: '초고압 가스대와 행성 폭풍 단위. 기상청이 예보를 포기한 구역입니다.',
    descKo: '표면이 없다. 얼리기 전에는 팔 것도 없다. 냉각 설비 없이 입찰하지 말 것.',
    accentHex: '#f2c48d',
  },
  {
    tier: 4,
    nameKo: '단일 항성계',
    nameEn: 'Single-Star Systems',
    unlockLicenseLevel: 7,
    voxelScaleShortKo: '1칸 = 약 0.01 AU',
    voxelScaleKo: '항성 광구와 공전 궤도 구획 단위. 거리 표기가 천문단위로 넘어갑니다.',
    descKo: '별 하나와 딸린 행성, 그리고 준공 여부가 불분명한 시설물 일체를 인수한다. 소등 책임은 시공사에 있다.',
    accentHex: '#ffd76a',
  },
  {
    tier: 5,
    nameKo: '문명 항성계',
    nameEn: 'Inhabited Star Systems',
    unlockLicenseLevel: 9,
    voxelScaleShortKo: '1칸 = 약 0.02 AU',
    voxelScaleKo: '복합 항성계와 거주 행성권 단위. 여기까지가 구형 장비의 법정 내구연한입니다.',
    descKo: '별이 둘이거나, 주민이 있거나, 별에 무허가 증축을 해 둔 현장이다. 대개 셋 다 해당한다.',
    accentHex: '#ff9ec7',
  },
  {
    tier: 6,
    nameKo: '은하',
    nameEn: 'Galaxies',
    unlockLicenseLevel: 11,
    voxelScaleShortKo: '1칸 = 항성계 1개',
    voxelScaleKo: '지난달에 통째로 철거하던 항성계가 이제 블록 1칸입니다. 나머지 1,999억 개는 별지로 갈음합니다.',
    descKo: '별 수천억 개와 그 한가운데의 초대질량 블랙홀. 초공간 우회도로 본선 구간이다.',
    accentHex: '#9d8cff',
  },
  {
    tier: 7, nameKo: '은하단', nameEn: 'Galaxy Clusters', unlockLicenseLevel: 13,
    voxelScaleShortKo: '1칸 = 왜소은하 1개',
    voxelScaleKo: '은하 하나가 이제 도면 위의 점입니다. 은하단 재개발 조합이 묶음 단위로 발주합니다.', descKo: '은하 수천 개와 그 사이를 채운 뜨거운 가스까지 일괄 수거한다. 개별 은하에는 별도 송달하지 않는다.', accentHex: '#ec9db8',
  },
  {
    tier: 8, nameKo: '우주 필라멘트', nameEn: 'Cosmic Filaments', unlockLicenseLevel: 15,
    voxelScaleShortKo: '1칸 = 은하단 1개',
    voxelScaleKo: '은하단 전체가 실밥 한 올로 분류됩니다. 필라멘트 매듭은 일괄 정리 대상입니다.', descKo: '우주 거대 구조의 교차점과 인접 공동을 하나의 필지로 묶어 철거한다. 측량 말뚝은 광년 단위로 박는다.', accentHex: '#9fcbb9',
  },
  {
    tier: 9, nameKo: '시공간 이상체', nameEn: 'Spacetime Anomalies', unlockLicenseLevel: 17,
    voxelScaleShortKo: '1칸 = 인과 지평 1개',
    voxelScaleKo: '인접한 칸끼리도 원인과 결과가 닿지 않습니다. 하자 보수 청구는 인과율 밖에서 기각됩니다.', descKo: '안팎과 전후가 뒤바뀐 구역. 준공 검사는 양면과 과거 시점까지 일괄 진행한다.', accentHex: '#c693df',
  },
  {
    tier: 10, nameKo: '다중우주', nameEn: 'Multiverse', unlockLicenseLevel: 19,
    voxelScaleShortKo: '1칸 = 관측 가능 우주 1개',
    voxelScaleKo: '한 칸이 이전 법인 시절 귀사가 알던 우주 전부입니다. 다중우주 대장에서 일괄 말소합니다.', descKo: '분기된 우주와 그 결재 원본을 함께 회수한다. 평행 본사의 이의 제기는 관할 외로 각하한다.', accentHex: '#f0d698',
  },
] as const;

// ─────────────────────────────────────────────────────────────────────────────
// 공용 층 조각
// ─────────────────────────────────────────────────────────────────────────────

const CITY_DEFAULT: CityDef = {
  blockMaterial: 'city_block',
  coreMaterial: 'tech_core',
  clusters: [3, 5],
  towersPerCluster: [5, 9],
  maxHeightVoxels: 3,
  coresPerCluster: 2,
};

function region(nameKo: string, material: MaterialId, secondary?: MaterialId): LayerDef[] {
  const materials: MaterialWeight[] = [{ material, weight: 3 }];
  if (secondary) materials.push({ material: secondary, weight: 1 });
  return [{ id: material, nameKo, rMin: 0, rMax: 1, materials, patchiness: 0.35 }];
}

const singleStar = {
  kind: 'star_system', planeTiltDeg: [10, 26], minAngularSeparationDeg: 60,
  megaCount: [0.45, 0.45, 0.1], naturalCount: [0.35, 0.65],
} satisfies Partial<StarSystemStructure>;
const inhabitedSystem = {
  kind: 'star_system', megaCount: [0, 0.55, 0.45], naturalCount: [0.4, 0.6],
} satisfies Partial<StarSystemStructure>;
function primary(radiusVoxels: number, photosphere: SubBodyDef['photosphere'], layers: LayerDef[] = [
  { ...region('광구', 'stellar_plasma')[0], rMin: 0.45 },
  { ...region('노심', 'fusion_core_plasma')[0], rMax: 0.45 },
]): SubBodyDef {
  return { id: 'primary', nameKo: '중심 항성', role: 'star', radiusVoxels, orbitRadiusVoxels: 0, layers, spawnChance: 1, photosphere };
}
const PLANET_NAMES: Record<string, string> = { outer_ice: '외곽 얼음 행성', draugr: '드라우그르', phobetor: '포베토르', strip_mine: '노천 채굴 행성' };
function planet(id: string, radiusVoxels: number, orbitRadiusVoxels: number, surface: MaterialId, core: MaterialId,
  spawnChance = 1, rings?: RingDef): SubBodyDef {
  return { id, nameKo: PLANET_NAMES[id] ?? id, role: 'planet', radiusVoxels, orbitRadiusVoxels, spawnChance, rings,
    layers: [{ ...region('외피', surface)[0], rMin: 0.55 }, { ...region('핵', core)[0], rMax: 0.55 }],
    bands: surface === 'hydrogen_helium' ? { tintHexes: ['#f6dcae', '#c98a58', '#fbeccd', '#a8684a'], bandCount: 6, turbulence: 0.4, stormSpots: [1, 1] } : undefined };
}
function rubble(innerRadiusVoxels: number, outerRadiusVoxels: number, targetVoxels: number): StarSystemStructure['belt'] {
  return { nameKo: '소행성대', innerRadiusVoxels, outerRadiusVoxels, thicknessVoxels: 2.4, targetVoxels,
    materials: [{ material: 'carbonaceous_chondrite', weight: 45 }, { material: 'olivine', weight: 30 }, { material: 'iron_nickel', weight: 25 }] };
}

export const CELESTIAL_BODIES: readonly CelestialBodyTemplate[] = [
  // ═══════════════════════════ Tier 1 — 소행성대 ═══════════════════════════
  {
    id: 'asteroid_c',
    realMassKg: 7.3e10,
    realRadiusKm: 0.22,
    tier: 1,
    nameKo: '탄소질 C형 소행성',
    nameEn: 'C-Type Carbonaceous Asteroid',
    spectralCode: 'C',
    archetype: 'asteroid',
    gridSize: 11,
    initialTempK: 160,
    ambientTempK: 160,
    baseRewardCredits: 300,
    licenseXp: 100,
    unlockLicenseLevel: 1,
    alienChance: 0.12,
    allowedAlienTraits: ['lithovore', 'boomer'],
    alienCount: [1, 2],
    hasCitiesChance: 0,
    hasRingsChance: 0,
    compositionSummaryKo:
      '탄소질 콘드라이트 72% · 레골리스 14% · 함수 광물 속 얼음 8% · 감람석 4% · 톨린 2%. 알려진 소행성의 약 75%가 이 유형이다.',
    demolitionOrderReasonKo:
      '초공간 우회도로 진입 램프 가드레일 설치 예정지에 45억 년간 무단 적치된 건축 폐기물로 확인됨.',
    blurbKo: '숯덩이처럼 검고 푸석한 돌무더기. 곡괭이 연수용으로 지정된 현장이다.',
    structure: {
      kind: 'single',
      shape: 'potato',
      radiusFrac: 0.78,
      lumpiness: 0.45,
      fillFactor: 0.821,
      craters: [2, 3],
      layers: [
        {
          id: 'regolith_crust',
          nameKo: '레골리스 표토',
          rMin: 0.84,
          rMax: 1,
          materials: [
            { material: 'regolith', weight: 65 },
            { material: 'carbonaceous_chondrite', weight: 35 },
          ],
          patchiness: 0.3,
        },
        {
          id: 'rubble_interior',
          nameKo: '돌무더기 내부',
          rMin: 0,
          rMax: 0.84,
          materials: [
            { material: 'carbonaceous_chondrite', weight: 78 },
            { material: 'water', weight: 12 },
            { material: 'olivine', weight: 7 },
            { material: 'tholin', weight: 3 },
          ],
          patchiness: 0.55,
        },
      ],
    },
    resourceScale: 5.82489646772229,
    hpScale: 1537 / 377, // Exact frozen durability of the 204-voxel starter.
    valueScale: 1.8647612648459,
    siteCostMult: 1,
    reheatRate: 0.01,
    targetClearSec: 96,
  },
  {
    id: 'asteroid_s',
    realMassKg: 1.9e11,
    realRadiusKm: 0.25,
    tier: 1,
    nameKo: '규산염 S형 소행성',
    nameEn: 'S-Type Silicate Asteroid',
    spectralCode: 'S',
    archetype: 'asteroid',
    gridSize: 11,
    initialTempK: 200,
    ambientTempK: 200,
    baseRewardCredits: 450,
    licenseXp: 100,
    unlockLicenseLevel: 1,
    alienChance: 0.15,
    allowedAlienTraits: ['lithovore', 'sonic_burrower'],
    alienCount: [1, 2],
    hasCitiesChance: 0,
    hasRingsChance: 0,
    compositionSummaryKo:
      '감람석 44% · 현무암질 휘석 30% · 레골리스 14% · 철-니켈 알갱이 12%. 소행성대 안쪽을 차지하는 돌덩이로 이토카와·에로스가 이 유형이다.',
    demolitionOrderReasonKo:
      '초공간 급행열차 42호선 톨게이트 신설 부지. 하이패스 차로 폭 3.5 m를 침범함.',
    blurbKo: '연두색 감람석이 촘촘히 박힌 단단한 돌덩이. 일반 콘드라이트 운석의 고향이지만 본 공사는 출생지 증명서를 따로 떼어 주지 않는다.',
    structure: {
      kind: 'single',
      shape: 'potato',
      radiusFrac: 0.8,
      lumpiness: 0.4,
      fillFactor: 0.82,
      craters: [2, 3],
      layers: [
        {
          id: 'regolith_crust',
          nameKo: '우주 풍화 표토',
          rMin: 0.86,
          rMax: 1,
          materials: [
            { material: 'regolith', weight: 60 },
            { material: 'olivine', weight: 40 },
          ],
          patchiness: 0.3,
        },
        {
          id: 'silicate_interior',
          nameKo: '규산염 암체',
          rMin: 0,
          rMax: 0.86,
          materials: [
            { material: 'olivine', weight: 48 },
            { material: 'basalt', weight: 36 },
            { material: 'iron_nickel', weight: 16 },
          ],
          patchiness: 0.6,
        },
      ],
    },
    resourceScale: 6.28326974816626,
    hpScale: 9.42024003614969,
    valueScale: 2.00930718095429,
    siteCostMult: 1,
    reheatRate: 0.01,
    targetClearSec: 96,
  },
  {
    id: 'asteroid_m',
    realMassKg: 8.0e11,
    realRadiusKm: 0.32,
    tier: 1,
    nameKo: '철-니켈 M형 소행성',
    nameEn: 'M-Type Metallic Asteroid',
    spectralCode: 'M (Xk)',
    archetype: 'asteroid',
    gridSize: 11,
    initialTempK: 190,
    ambientTempK: 190,
    baseRewardCredits: 900,
    licenseXp: 100,
    unlockLicenseLevel: 2,
    alienChance: 0.3,
    allowedAlienTraits: ['lithovore', 'metallic_gleaner'],
    alienCount: [1, 3],
    hasCitiesChance: 0,
    hasRingsChance: 0,
    compositionSummaryKo:
      '철-니켈 합금 78% · 감람석 포획암 12% · 레골리스 7% · 백금족 광맥 3%. 부서진 원시 행성의 핵이 드러난 것으로, 프시케가 대표 사례다.',
    demolitionOrderReasonKo:
      '은하 지방세 45억 년분 체납에 따른 압류 자산. 공매 유찰로 철거 후 고철 처분함.',
    blurbKo: '통째로 금속인 소행성. 단단하지만 값이 나가서 견적이 후하다.',
    structure: {
      kind: 'single',
      shape: 'potato',
      radiusFrac: 0.76,
      lumpiness: 0.3,
      fillFactor: 0.84,
      craters: [2, 3],
      layers: [
        {
          id: 'dust_veneer',
          nameKo: '금속 먼지 박막',
          rMin: 0.9,
          rMax: 1,
          materials: [
            { material: 'regolith', weight: 55 },
            { material: 'iron_nickel', weight: 45 },
          ],
          patchiness: 0.25,
        },
        {
          id: 'metal_body',
          nameKo: '노출된 원시 핵',
          rMin: 0,
          rMax: 0.9,
          materials: [
            { material: 'iron_nickel', weight: 84 },
            { material: 'olivine', weight: 16 },
          ],
          patchiness: 0.7,
        },
      ],
      veins: [{ material: 'platinum_group', count: [3, 4], length: [3, 5], rMin: 0.1, rMax: 0.85 }],
    },
    resourceScale: 5.9497005988024,
    hpScale: 1197.22932945074,
    valueScale: 1.89381112664864,
    siteCostMult: 1,
    reheatRate: 0.01,
    targetClearSec: 112,
  },
  {
    id: 'comet_nucleus',
    realMassKg: 1e13,
    realRadiusKm: 1.65,
    tier: 1,
    nameKo: '단주기 얼음 혜성핵',
    nameEn: 'Short-Period Icy Comet Nucleus',
    spectralCode: 'JFC',
    archetype: 'comet',
    gridSize: 11,
    initialTempK: 210,
    ambientTempK: 210,
    baseRewardCredits: 600,
    licenseXp: 100,
    unlockLicenseLevel: 2,
    alienChance: 0.35,
    allowedAlienTraits: ['entropy_eater', 'breeder', 'frost_mite'],
    alienCount: [2, 4],
    hasCitiesChance: 0,
    hasRingsChance: 0,
    compositionSummaryKo:
      '물 얼음 52% · 이산화탄소 16% · 먼지(레골리스) 14% · 탄소질 껍질 10% · 암모니아 5% · 톨린 3%. 근일점 부근이라 CO₂ 주머니가 기체 상태로 분출 중이며, 194.7 K 아래로 식혀야 회수된다.',
    demolitionOrderReasonKo:
      '공전 주기 6.4년마다 본선 차로에 얼음 부스러기를 흘린 상습 적재 불량 천체로 분류됨.',
    blurbKo: '오리 모양으로 붙은 더러운 눈덩이. 냉각기 실습 현장이다.',
    structure: {
      kind: 'single',
      shape: 'bilobed',
      radiusFrac: 0.8,
      lumpiness: 0.35,
      fillFactor: 0.7,
      layers: [
        {
          id: 'dark_crust',
          nameKo: '검은 유기물 껍질',
          rMin: 0.88,
          rMax: 1,
          materials: [
            { material: 'carbonaceous_chondrite', weight: 45 },
            { material: 'regolith', weight: 35 },
            { material: 'tholin', weight: 20 },
          ],
          patchiness: 0.4,
        },
        {
          id: 'ice_interior',
          nameKo: '휘발성 얼음 내부',
          rMin: 0,
          rMax: 0.88,
          materials: [
            { material: 'water', weight: 62 },
            { material: 'carbon_dioxide', weight: 19 },
            { material: 'regolith', weight: 13 },
            { material: 'ammonia', weight: 6 },
          ],
          patchiness: 0.65,
        },
      ],
    },
    resourceScale: 5.83466666666667,
    hpScale: 8748.00024688593,
    valueScale: 2.91686431237072,
    siteCostMult: 1,
    reheatRate: 0.02,
    targetClearSec: 96,
  },

  // ═══════════════════════════ Tier 2 — 암석 행성 ═══════════════════════════
  {
    id: 'desert_planet',
    realMassKg: 6.42e23,
    realRadiusKm: 3390,
    tier: 2,
    nameKo: '건조 사막 행성',
    nameEn: 'Arid Desert World',
    spectralCode: 'Sd',
    archetype: 'desert_planet',
    gridSize: 23,
    initialTempK: 210,
    ambientTempK: 210,
    baseRewardCredits: 4000,
    licenseXp: 220,
    unlockLicenseLevel: 3,
    alienChance: 0.6,
    allowedAlienTraits: ['lithovore', 'predator', 'boomer', 'metallic_gleaner', 'sonic_burrower'],
    alienCount: [3, 6],
    hasCitiesChance: 0.15,
    hasRingsChance: 0,
    compositionSummaryKo:
      '산화철 모래와 석영 사구로 덮인 현무암 지각, 브리지마나이트 맨틀, 철-니켈 핵. 극관은 드라이아이스와 물 얼음이며 희박한 CO₂ 대기가 남아 있다. 평균 210 K.',
    demolitionOrderReasonKo:
      '은하 표준 졸음쉼터 설치 기준(매 3 파섹당 1개소)에 따른 화장실 부지 수용.',
    blurbKo: '통째로 녹슨 붉은 행성. 한때 강이 흘렀다는 민원이 있으나 증빙 서류가 증발했다.',
    structure: {
      kind: 'single',
      shape: 'sphere',
      radiusFrac: 0.84,
      lumpiness: 0.08,
      fillFactor: 1,
      craters: [4, 8],
      layers: [
        {
          id: 'dune_surface',
          nameKo: '사구 지표',
          rMin: 0.88,
          rMax: 1,
          materials: [
            { material: 'iron_oxide_sand', weight: 55 },
            { material: 'quartz', weight: 30 },
            { material: 'basalt', weight: 15 },
          ],
          patchiness: 0.6,
        },
        {
          id: 'basalt_crust',
          nameKo: '현무암 지각',
          rMin: 0.62,
          rMax: 0.88,
          materials: [
            { material: 'basalt', weight: 70 },
            { material: 'olivine', weight: 30 },
          ],
          patchiness: 0.5,
        },
        {
          id: 'mantle',
          nameKo: '규산염 맨틀',
          rMin: 0.3,
          rMax: 0.62,
          materials: [
            { material: 'bridgmanite', weight: 70 },
            { material: 'olivine', weight: 30 },
          ],
          patchiness: 0.5,
        },
        {
          id: 'core',
          nameKo: '식은 금속 핵',
          rMin: 0,
          rMax: 0.3,
          materials: [
            { material: 'iron_nickel', weight: 60 },
            { material: 'dense_iron_core', weight: 40 },
          ],
          patchiness: 0.4,
        },
      ],
      polarCaps: {
        materials: [
          { material: 'carbon_dioxide', weight: 60 },
          { material: 'water', weight: 40 },
        ],
        minLatitudeDeg: 68,
        thicknessVoxels: 1,
      },
      atmosphere: { material: 'carbon_dioxide', thicknessVoxels: 1, coverage: 0.1 },
      cities: { ...CITY_DEFAULT, clusters: [1, 2], towersPerCluster: [3, 5], maxHeightVoxels: 2 },
    },
    resourceScale: 0.595311410716086,
    hpScale: 1242.67511925249,
    valueScale: 0.474988031587765,
    siteCostMult: 5,
    reheatRate: 0.012,
    targetClearSec: 131,
  },
  {
    id: 'ocean_world',
    realMassKg: 5.97e24,
    realRadiusKm: 6371,
    tier: 2,
    nameKo: '거주 가능 해양 문명 행성',
    nameEn: 'Inhabited Ocean World',
    spectralCode: 'Gaia-Ⅲ',
    archetype: 'ocean_world',
    gridSize: 25,
    initialTempK: 288,
    ambientTempK: 288,
    baseRewardCredits: 8000,
    licenseXp: 220,
    unlockLicenseLevel: 4,
    alienChance: 1,
    allowedAlienTraits: ['intelligent', 'breeder', 'predator'],
    alienCount: [6, 10],
    hasCitiesChance: 1,
    hasRingsChance: 0,
    compositionSummaryKo:
      '표면의 68%가 액체 물. 대륙은 생물권 표토와 석영·현무암, 그 아래 브리지마나이트 맨틀과 철 핵. 질소-산소 대기가 21% 산소를 품고 있고, 대륙마다 복셀 도시가 야간 조명을 켜 놓았다. 평균 288 K.',
    demolitionOrderReasonKo:
      '초공간 우회도로 본선 통과 구간. 철거 계획은 가장 가까운 항성계 지하 민원실에 50 표준년간 공람되었으며 접수된 이의는 0건임.',
    blurbKo: '대체로 무해한 푸른 행성. 주민들이 수건을 흔들고 있으나 환영 인사는 아닌 것으로 보인다.',
    structure: {
      kind: 'single',
      shape: 'sphere',
      radiusFrac: 0.83,
      lumpiness: 0.1,
      fillFactor: 1,
      layers: [
        {
          id: 'continental_crust',
          nameKo: '대륙 지각',
          rMin: 0.86,
          rMax: 1,
          materials: [
            { material: 'biosphere', weight: 40 },
            { material: 'basalt', weight: 30 },
            { material: 'quartz', weight: 30 },
          ],
          patchiness: 0.7,
        },
        {
          id: 'oceanic_crust',
          nameKo: '현무암 하부 지각',
          rMin: 0.7,
          rMax: 0.86,
          materials: [
            { material: 'basalt', weight: 75 },
            { material: 'olivine', weight: 25 },
          ],
          patchiness: 0.5,
        },
        {
          id: 'mantle',
          nameKo: '대류하는 맨틀',
          rMin: 0.36,
          rMax: 0.7,
          materials: [
            { material: 'bridgmanite', weight: 72 },
            { material: 'olivine', weight: 20 },
            { material: 'magma', weight: 8 },
          ],
          patchiness: 0.55,
        },
        {
          id: 'outer_core',
          nameKo: '외핵',
          rMin: 0.18,
          rMax: 0.36,
          materials: [
            { material: 'iron_nickel', weight: 80 },
            { material: 'magma', weight: 20 },
          ],
          patchiness: 0.4,
        },
        {
          id: 'inner_core',
          nameKo: '내핵',
          rMin: 0,
          rMax: 0.18,
          materials: [{ material: 'dense_iron_core', weight: 100 }],
          patchiness: 0,
        },
      ],
      ocean: { material: 'water', coverage: 0.68, depthVoxels: 2.15, distribution: 'global' },
      polarCaps: { materials: [{ material: 'water', weight: 100 }], minLatitudeDeg: 75, thicknessVoxels: 1 },
      atmosphere: { material: 'air', thicknessVoxels: 1, coverage: 0.22 },
      cities: CITY_DEFAULT,
    },
    resourceScale: 0.620723053450333,
    hpScale: 34702.9642484906,
    valueScale: 0.649174657002456,
    siteCostMult: 5,
    reheatRate: 0.012,
    targetClearSec: 158,
  },
  {
    id: 'lava_planet',
    realMassKg: 4.87e24,
    realRadiusKm: 6052,
    tier: 2,
    nameKo: '초기 마그마 화산 행성',
    nameEn: 'Volcanic Magma Planet',
    spectralCode: 'Hadean-Ⅰ',
    archetype: 'lava_planet',
    gridSize: 25,
    initialTempK: 1500,
    ambientTempK: 1500,
    baseRewardCredits: 6000,
    licenseXp: 220,
    unlockLicenseLevel: 3,
    alienChance: 0.5,
    allowedAlienTraits: ['boomer', 'lithovore', 'thermovore', 'entropy_eater'],
    alienCount: [3, 6],
    hasCitiesChance: 0,
    hasRingsChance: 0,
    compositionSummaryKo:
      '얇은 현무암 껍질 사이로 마그마 바다가 드러난 젊은 행성. 표면에 황 퇴적층, 그 아래 규산염 용융층과 브리지마나이트 맨틀, 고온의 철 핵. 평균 1,500 K로, 마그마는 1,150 K 아래에서 급랭 흑요석이 된다.',
    demolitionOrderReasonKo:
      '준공 검사 전 무허가 화기 사용 및 분진·악취 민원 4,300만 건 누적에 따른 강제 대집행.',
    blurbKo: '아직 굳지도 않은 신축 행성. 하자 보수 기간 중이지만 시공사가 45억 년 전에 폐업했다.',
    structure: {
      kind: 'single',
      shape: 'sphere',
      radiusFrac: 0.84,
      lumpiness: 0.12,
      fillFactor: 1,
      layers: [
        {
          id: 'lava_crust',
          nameKo: '갈라진 용암 껍질',
          rMin: 0.86,
          rMax: 1,
          materials: [
            { material: 'basalt', weight: 46 },
            { material: 'magma', weight: 34 },
            { material: 'sulfur', weight: 20 },
          ],
          patchiness: 0.75,
        },
        {
          id: 'magma_ocean',
          nameKo: '마그마 바다',
          rMin: 0.52,
          rMax: 0.86,
          materials: [
            { material: 'magma', weight: 68 },
            { material: 'basalt', weight: 16 },
            { material: 'olivine', weight: 16 },
          ],
          patchiness: 0.6,
        },
        {
          id: 'mantle',
          nameKo: '하부 맨틀',
          rMin: 0.26,
          rMax: 0.52,
          materials: [
            { material: 'bridgmanite', weight: 78 },
            { material: 'magma', weight: 22 },
          ],
          patchiness: 0.5,
        },
        {
          id: 'core',
          nameKo: '백열 철 핵',
          rMin: 0,
          rMax: 0.26,
          materials: [
            { material: 'dense_iron_core', weight: 60 },
            { material: 'iron_nickel', weight: 40 },
          ],
          patchiness: 0.4,
        },
      ],
    },
    resourceScale: 0.599501735304759,
    hpScale: 1678.93240979373,
    valueScale: 0.479690712209085,
    siteCostMult: 5,
    reheatRate: 0.012,
    targetClearSec: 149,
  },
  {
    id: 'methane_moon',
    realMassKg: 1.35e23,
    realRadiusKm: 2575,
    tier: 2,
    nameKo: '메탄 호수 타이탄형 위성',
    nameEn: 'Titan-Like Methane Moon',
    spectralCode: 'Tt',
    archetype: 'methane_moon',
    gridSize: 23,
    initialTempK: 94,
    ambientTempK: 94,
    baseRewardCredits: 4500,
    licenseXp: 220,
    unlockLicenseLevel: 3,
    alienChance: 0.7,
    allowedAlienTraits: ['entropy_eater', 'frost_mite', 'breeder'],
    alienCount: [3, 7],
    hasCitiesChance: 0,
    hasRingsChance: 0,
    compositionSummaryKo:
      '암석처럼 단단한 물 얼음 지각 위에 톨린 사구와 액체 메탄 호수. 지하에는 암모니아가 섞인 얼음 맨틀, 중심에는 함수 규산염 핵. 질소 대기가 두껍다. 94 K — 메탄은 90.7 K, 질소는 63 K에서 언다.',
    demolitionOrderReasonKo:
      '모행성 고리 관광 열차의 조망권을 침해한다는 민원 1건(익명, 모행성 본인 추정) 인용.',
    blurbKo: '주황색 안개 아래 메탄 비가 내리는 위성. 3.3 K만 식히면 호수가 전부 언다.',
    structure: {
      kind: 'single',
      shape: 'sphere',
      radiusFrac: 0.84,
      lumpiness: 0.06,
      fillFactor: 1,
      layers: [
        {
          id: 'organic_surface',
          nameKo: '톨린 사구와 얼음 암반',
          rMin: 0.86,
          rMax: 1,
          materials: [
            { material: 'water', weight: 50 },
            { material: 'tholin', weight: 50 },
          ],
          patchiness: 0.65,
        },
        {
          id: 'ice_mantle',
          nameKo: '암모니아-물 얼음 맨틀',
          rMin: 0.48,
          rMax: 0.86,
          materials: [
            { material: 'water', weight: 68 },
            { material: 'ammonia', weight: 26 },
            { material: 'methane', weight: 6 },
          ],
          patchiness: 0.55,
        },
        {
          id: 'hydrated_core',
          nameKo: '함수 규산염 핵',
          rMin: 0,
          rMax: 0.48,
          materials: [
            { material: 'carbonaceous_chondrite', weight: 55 },
            { material: 'olivine', weight: 30 },
            { material: 'iron_nickel', weight: 15 },
          ],
          patchiness: 0.5,
        },
      ],
      ocean: { material: 'methane', coverage: 0.2, depthVoxels: 1, distribution: 'polar' },
      atmosphere: { material: 'air', thicknessVoxels: 1.75, coverage: 0.3 },
    },
    resourceScale: 0.556667231264663,
    hpScale: 629007.7909732,
    valueScale: 0.446350687170718,
    siteCostMult: 5,
    reheatRate: 0.015,
    targetClearSec: 131,
  },

  // ═════════════════════ Tier 3 — 거대 가스/얼음 행성 ═════════════════════
  {
    id: 'ice_giant',
    realMassKg: 1.02e26,
    realRadiusKm: 24622,
    tier: 3,
    nameKo: '천왕성형 얼음 거대 행성',
    nameEn: 'Uranus/Neptune-like Ice Giant',
    spectralCode: 'Ⅰg (N-class)',
    archetype: 'ice_giant',
    gridSize: 43,
    initialTempK: 300,
    ambientTempK: 300,
    baseRewardCredits: 45000,
    licenseXp: 420,
    unlockLicenseLevel: 5,
    alienChance: 0.5,
    allowedAlienTraits: ['entropy_eater', 'frost_mite', 'breeder', 'boomer', 'quantum_slime'],
    alienCount: [4, 8],
    hasCitiesChance: 0,
    hasRingsChance: 0.4,
    compositionSummaryKo:
      '메탄이 붉은빛을 흡수해 청록색으로 보이는 수소-헬륨 외피, 그 아래 물·암모니아·메탄의 "뜨거운 얼음" 맨틀, 다이아몬드 비가 쌓이는 층, 탄화규소가 섞인 다이아몬드 핵. 실제 구름 꼭대기는 59 K, 맨틀은 수천 K이나 행정 평균 300 K로 고시한다. 물 273 K → 암모니아 195 K → 메탄 91 K → 수소 14 K 순으로 언다.',
    demolitionOrderReasonKo:
      '자전축이 98° 기울어 누운 채 공전함. 은하 도로교통법 제42조(차로 내 횡와 금지) 위반.',
    blurbKo: '옆으로 누워 도는 청록색 구슬. 속에서는 다이아몬드가 비처럼 내린다.',
    structure: {
      kind: 'single',
      shape: 'oblate',
      radiusFrac: 0.78,
      lumpiness: 0,
      polarRatio: 0.97,
      fillFactor: 0.97,
      layers: [
        {
          id: 'envelope',
          nameKo: '수소-헬륨-메탄 외피',
          rMin: 0.78,
          rMax: 1,
          materials: [
            { material: 'hydrogen_helium', weight: 76 },
            { material: 'methane', weight: 24 },
          ],
          patchiness: 0.8,
        },
        {
          id: 'hot_ice_mantle',
          nameKo: '초임계 얼음 맨틀',
          rMin: 0.34,
          rMax: 0.78,
          materials: [
            { material: 'water', weight: 56 },
            { material: 'ammonia', weight: 26 },
            { material: 'methane', weight: 18 },
          ],
          patchiness: 0.6,
        },
        {
          id: 'diamond_rain',
          nameKo: '다이아몬드 강우층',
          rMin: 0.2,
          rMax: 0.34,
          materials: [
            { material: 'water', weight: 55 },
            { material: 'diamond', weight: 30 },
            { material: 'silicon_carbide', weight: 15 },
          ],
          patchiness: 0.35,
        },
        {
          id: 'core',
          nameKo: '다이아몬드-암석 핵',
          rMin: 0,
          rMax: 0.2,
          materials: [
            { material: 'diamond', weight: 50 },
            { material: 'bridgmanite', weight: 30 },
            { material: 'iron_nickel', weight: 20 },
          ],
          patchiness: 0.3,
        },
      ],
      rings: {
        innerRadiusFrac: 1.12,
        outerRadiusFrac: 1.24,
        thicknessVoxels: 1,
        density: 0.3,
        tiltDeg: [70, 98],
        materials: [
          { material: 'carbonaceous_chondrite', weight: 60 },
          { material: 'water', weight: 40 },
        ],
      },
      bands: { tintHexes: ['#ffffff', '#e4fbff', '#f6ffff'], bandCount: 5, turbulence: 0.15, stormSpots: [0, 1] },
    },
    resourceScale: 0.202973005729054,
    hpScale: 482475.917047173,
    valueScale: 0.506654071415087,
    siteCostMult: 35,
    reheatRate: 0.015,
    targetClearSec: 165,
  },
  {
    id: 'gas_giant',
    realMassKg: 1.90e27,
    realRadiusKm: 69911,
    tier: 3,
    nameKo: '목성형 줄무늬 가스 거대 행성',
    nameEn: 'Jupiter/Saturn-like Banded Gas Giant',
    spectralCode: 'Ⅱg (J-class)',
    archetype: 'gas_giant',
    gridSize: 45,
    initialTempK: 165,
    ambientTempK: 165,
    baseRewardCredits: 50000,
    licenseXp: 420,
    unlockLicenseLevel: 6,
    alienChance: 0.6,
    allowedAlienTraits: ['boomer', 'breeder', 'predator'],
    alienCount: [5, 9],
    hasCitiesChance: 0,
    hasRingsChance: 0.85,
    compositionSummaryKo:
      '암모니아 얼음 구름띠, 분자 수소-헬륨 외피, 행성 질량의 대부분을 차지하는 액체 금속 수소 맨틀, 경계가 흐릿한 암석-얼음 핵. 고리는 99% 물 얼음이다. 1기압 고도 기준 165 K — 금속 수소는 45 K, 외피는 14 K에서 언다.',
    demolitionOrderReasonKo:
      '고리가 인접 차로 2개를 무단 점유. 점용료 납부 독촉장 9,000만 통이 대적점에 흡수되어 반송됨.',
    blurbKo: '실패한 별. 줄무늬 구름과 고리, 그리고 350년째 꺼지지 않는 폭풍을 달고 있다.',
    structure: {
      kind: 'single',
      shape: 'oblate',
      radiusFrac: 0.79,
      lumpiness: 0,
      polarRatio: 0.92,
      fillFactor: 0.92,
      layers: [
        {
          id: 'cloud_deck',
          nameKo: '암모니아 구름띠',
          rMin: 0.9,
          rMax: 1,
          materials: [
            { material: 'hydrogen_helium', weight: 68 },
            { material: 'ammonia', weight: 32 },
          ],
          patchiness: 0.85,
        },
        {
          id: 'molecular_envelope',
          nameKo: '분자 수소 외피',
          rMin: 0.64,
          rMax: 0.9,
          materials: [{ material: 'hydrogen_helium', weight: 100 }],
          patchiness: 0,
        },
        {
          id: 'metallic_mantle',
          nameKo: '액체 금속 수소 맨틀',
          rMin: 0.24,
          rMax: 0.64,
          materials: [{ material: 'metallic_hydrogen', weight: 100 }],
          patchiness: 0,
        },
        {
          id: 'fuzzy_core',
          nameKo: '흐릿한 암석-얼음 핵',
          rMin: 0,
          rMax: 0.24,
          materials: [
            { material: 'bridgmanite', weight: 40 },
            { material: 'dense_iron_core', weight: 30 },
            { material: 'water', weight: 30 },
          ],
          patchiness: 0.4,
        },
      ],
      rings: {
        innerRadiusFrac: 1.1,
        outerRadiusFrac: 1.23,
        thicknessVoxels: 1,
        density: 0.6,
        tiltDeg: [5, 27],
        materials: [
          { material: 'water', weight: 85 },
          { material: 'regolith', weight: 15 },
        ],
      },
      bands: {
        tintHexes: ['#fff3df', '#e9b98a', '#fbe3c2', '#d99a6c', '#fff0d6', '#c98a66'],
        bandCount: 9,
        turbulence: 0.45,
        stormSpots: [1, 2],
      },
    },
    resourceScale: 0.182406728302194,
    hpScale: 2505322.01167145,
    valueScale: 0.188590053288311,
    siteCostMult: 35,
    reheatRate: 0.015,
    targetClearSec: 182,
  },

  // ═══════════════════════════ Tier 4 — 항성 ═══════════════════════════
  {
    id: 'red_dwarf',
    realMassKg: 4e29,
    realRadiusKm: 170000,
    tier: 4,
    nameKo: 'M형 적색 왜성',
    nameEn: 'M-Type Red Dwarf',
    spectralCode: 'M4 V',
    archetype: 'star',
    gridSize: 177,
    initialTempK: 3200,
    ambientTempK: 3200,
    baseRewardCredits: 280000,
    licenseXp: 700,
    unlockLicenseLevel: 7,
    alienChance: 0.35,
    allowedAlienTraits: ['entropy_eater', 'thermovore'],
    alienCount: [3, 6],
    hasCitiesChance: 0,
    hasRingsChance: 0,
    compositionSummaryKo: '붉은 왜성 주위로 암석 행성과 얼음 행성들이 넓은 궤도를 돈다. 바깥 궤도까지 한 필지다.',
    demolitionOrderReasonKo: '수명 4조 년짜리 불법 가로등과 부속 행성 일체가 우회도로 예정지에 걸림.',
    blurbKo: '별은 작아도 딸린 주소가 많다. 철거 통지서는 한 장이면 된다.',
    structure: {
      ...singleStar,
      star: primary(11, [0xffcd78, 0xf05223, 0x9e1b10]),
      planets: [planet('b', 7, 40, 'basalt', 'iron_nickel'), planet('c', 7.5, 52, 'magma', 'dense_iron_core', 0.8),
        planet('d', 8, 64, 'ice_crystal', 'olivine'), planet('e', 7, 74, 'ice_crystal', 'olivine', 0.6)],
      belt: rubble(77, 86, 1600),
    },
    paletteOverrides: {
      stellar_plasma: { colorHex: '#ff8f6b', emissiveHex: '#ff5a3c', frozenColorHex: '#a85c7e' },
      fusion_core_plasma: { colorHex: '#ffd0a8', emissiveHex: '#ffb07a', frozenColorHex: '#fff0e6' },
    },
    budget: { durability: 120334.484375, price: 166688, voxels: 4367 },
    resourceScale: 1,
    hpScale: 101455355.407135,
    valueScale: 3.98653561916838,
    siteCostMult: 260,
    reheatRate: 0.02,
    targetClearSec: 162,
  },
  {
    id: 'yellow_star',
    realMassKg: 1.99e30,
    realRadiusKm: 695700,
    tier: 4,
    nameKo: 'G형 황색 주계열성',
    nameEn: 'G-Type Yellow Main Sequence Star',
    spectralCode: 'G2 V',
    archetype: 'star',
    gridSize: 177,
    initialTempK: 5800,
    ambientTempK: 5800,
    baseRewardCredits: 320000,
    licenseXp: 700,
    unlockLicenseLevel: 8,
    alienChance: 0.3,
    allowedAlienTraits: ['entropy_eater', 'boomer'],
    alienCount: [3, 6],
    hasCitiesChance: 0,
    hasRingsChance: 0,
    compositionSummaryKo: '5,800 K의 황색 주계열성 주위로 용암 행성과 암석 행성이 돈다. 고리 달린 가스 행성이 관측되기도 한다.',
    demolitionOrderReasonKo: '항성계 전역에 내려진 야간 조도 개선 명령을 46억 회 불이행.',
    blurbKo: '난방을 끊기 전에 주변 행성부터 치우라는 권고가 있다.',
    paletteOverrides: { stellar_plasma: { colorHex: '#ffd76a', emissiveHex: '#ffb52e', frozenColorHex: '#d9a45c' } },
    structure: {
      ...singleStar,
      star: primary(13, [0xfff6d0, 0xffbc35, 0xe8761e]),
      planets: [planet('b', 7, 44, 'magma', 'dense_iron_core'), planet('c', 8, 58, 'basalt', 'iron_nickel'),
        planet('d', 9.5, 70, 'hydrogen_helium', 'metallic_hydrogen', 0.75, {
          innerRadiusFrac: 1.35, outerRadiusFrac: 1.75, thicknessVoxels: 1, density: 0.8, tiltDeg: [10, 25],
          materials: [{ material: 'ice_crystal', weight: 1 }] })],
      belt: rubble(77, 86, 1900),
    },
    budget: { durability: 161536.796875, price: 224298, voxels: 4290 },
    resourceScale: 1,
    hpScale: 2667896743.69665,
    valueScale: 3.3938907592669,
    siteCostMult: 260,
    reheatRate: 0.02,
    targetClearSec: 171,
  },
  {
    id: 'blue_supergiant',
    realMassKg: 4e31,
    realRadiusKm: 2.8e7,
    tier: 4,
    nameKo: 'O형 청색 초거성',
    nameEn: 'O/B-Type Blue Supergiant',
    spectralCode: 'O9.5–B8 Ⅰa',
    archetype: 'star',
    gridSize: 177,
    initialTempK: 11500,
    ambientTempK: 11500,
    baseRewardCredits: 400000,
    licenseXp: 700,
    unlockLicenseLevel: 8,
    alienChance: 0.25,
    allowedAlienTraits: ['boomer', 'entropy_eater'],
    alienCount: [2, 5],
    hasCitiesChance: 0,
    hasRingsChance: 0,
    compositionSummaryKo: '푸른 초거성의 강한 빛이 외곽 행성과 소행성대를 비춘다. 광구 아래에는 고온의 핵융합 노심이 있다.',
    demolitionOrderReasonKo: '초신성 폭발 예정 구역에 잔류한 행성과 궤도 시설을 포함해 선제 철거.',
    blurbKo: '별이 먼저 터지면 부속 행성 철거비까지 날아간다.',
    structure: {
      ...singleStar,
      star: primary(16, [0xffffff, 0x77baff, 0x3652bb]),
      planets: [planet('b', 8, 52, 'magma', 'dense_iron_core', 0.75), planet('c', 9.5, 68, 'hydrogen_helium', 'metallic_hydrogen', 0.75)],
      belt: rubble(77, 86, 2000), bannedFeatures: ['planetary_disk'],
    },
    paletteOverrides: {
      stellar_plasma: { colorHex: '#9fc4ff', emissiveHex: '#6fa3ff', frozenColorHex: '#66b8ff' },
      fusion_core_plasma: { colorHex: '#e6f0ff', emissiveHex: '#ffffff', frozenColorHex: '#ffffff' },
    },
    budget: { durability: 250056.453125, price: 347346, voxels: 4445 },
    resourceScale: 1,
    hpScale: 11273407856.3884,
    valueScale: 2.67501099354576,
    siteCostMult: 260,
    reheatRate: 0.02,
    targetClearSec: 180,
  },

  // ═══════════════════════════ Tier 5 — 항성계 ═══════════════════════════
  {
    id: 'star_system',
    realMassKg: 2e30,
    realRadiusKm: 4.5e9,
    tier: 5,
    nameKo: '행성계 종합 철거',
    nameEn: 'Multi-Body Star System Diorama',
    spectralCode: 'G2 V + 3p + belt',
    archetype: 'star_system',
    gridSize: 225,
    initialTempK: 5800,
    ambientTempK: 5800,
    baseRewardCredits: 3000000,
    licenseXp: 1100,
    unlockLicenseLevel: 9,
    alienChance: 1,
    allowedAlienTraits: [
      'intelligent',
      'breeder',
      'predator',
      'lithovore',
      'boomer',
      'entropy_eater',
      'thermovore',
      'metallic_gleaner',
      'frost_mite',
      'sonic_burrower',
      'chrono_turtle',
      'bureaucrat_crab',
    ],
    alienCount: [8, 12],
    hasCitiesChance: 1,
    hasRingsChance: 1,
    compositionSummaryKo:
      '중심의 G형 항성 하나, 안쪽의 용암 행성, 주민이 사는 해양 행성, 고리 달린 가스 행성(확률 생성), 그리고 바깥의 소행성대. 온도계는 항성 기준 5,800 K이며 식는 순서대로 마그마 1,150 K → 물 273 K → 대기 63 K → 항성 48 K → 노심 24 K → 가스 외피 14 K가 언다.',
    demolitionOrderReasonKo:
      '초공간 우회도로 제7공구 나들목 부지. 항성계 전체가 하나의 필지로 등기되어 분할 철거가 불가함.',
    blurbKo: '별 하나와 딸린 식구 전부. 축척은 맞지 않지만 견적서는 정확하다.',
    structure: {
      ...inhabitedSystem,
      planeTiltDeg: [12, 28],
      minAngularSeparationDeg: 80,
      star: {
        id: 'central_star',
        nameKo: '중심 항성',
        role: 'star',
        radiusVoxels: 12.5, photosphere: [0xfff6d0, 0xffc247, 0xe8761e],
        orbitRadiusVoxels: 0,
        spawnChance: 1,
        layers: [
          {
            id: 'photosphere',
            nameKo: '광구',
            rMin: 0.45,
            rMax: 1,
            materials: [{ material: 'stellar_plasma', weight: 100 }],
            patchiness: 0,
          },
          {
            id: 'core',
            nameKo: '노심',
            rMin: 0,
            rMax: 0.45,
            materials: [{ material: 'fusion_core_plasma', weight: 100 }],
            patchiness: 0,
          },
        ],
      },
      planets: [
        {
          id: 'inner_lava',
          nameKo: '제1행성 (용암)',
          role: 'planet',
          radiusVoxels: 7,
          orbitRadiusVoxels: 46,
          spawnChance: 1,
          layers: [
            {
              id: 'crust',
              nameKo: '용암 껍질',
              rMin: 0.55,
              rMax: 1,
              materials: [
                { material: 'magma', weight: 55 },
                { material: 'basalt', weight: 45 },
              ],
              patchiness: 0.92,
            },
            {
              id: 'core',
              nameKo: '철 핵',
              rMin: 0,
              rMax: 0.55,
              materials: [{ material: 'dense_iron_core', weight: 100 }],
              patchiness: 0,
            },
          ],
        },
        {
          id: 'inhabited_ocean',
          nameKo: '제2행성 (거주)',
          role: 'planet',
          radiusVoxels: 9,
          orbitRadiusVoxels: 64,
          spawnChance: 1,
          inhabited: true,
          layers: [
            {
              id: 'crust',
              nameKo: '대륙 지각',
              rMin: 0.7,
              rMax: 1,
              materials: [
                { material: 'biosphere', weight: 50 },
                { material: 'basalt', weight: 50 },
              ],
              patchiness: 0.92,
            },
            {
              id: 'mantle',
              nameKo: '맨틀',
              rMin: 0.35,
              rMax: 0.7,
              materials: [{ material: 'bridgmanite', weight: 100 }],
              patchiness: 0,
            },
            {
              id: 'core',
              nameKo: '핵',
              rMin: 0,
              rMax: 0.35,
              materials: [{ material: 'dense_iron_core', weight: 100 }],
              patchiness: 0,
            },
          ],
          ocean: { material: 'water', coverage: 0.6, depthVoxels: 1, distribution: 'global' },
          atmosphere: { material: 'air', thicknessVoxels: 1, coverage: 0.18 },
          cities: { ...CITY_DEFAULT, clusters: [5, 7], towersPerCluster: [5, 9], maxHeightVoxels: 4, coresPerCluster: 2 },
        },
        {
          id: 'outer_gas',
          nameKo: '제3행성 (가스)',
          role: 'planet',
          radiusVoxels: 10.5, bands: { tintHexes: ['#f6dcae', '#c98a58', '#fbeccd', '#a8684a', '#e9bd86'], bandCount: 7, turbulence: 0.5, stormSpots: [1, 1] },
          orbitRadiusVoxels: 78,
          spawnChance: 0.8,
          layers: [
            {
              id: 'envelope',
              nameKo: '수소 외피',
              rMin: 0.6,
              rMax: 1,
              materials: [{ material: 'hydrogen_helium', weight: 100 }],
              patchiness: 0,
            },
            {
              id: 'metallic',
              nameKo: '금속 수소',
              rMin: 0,
              rMax: 0.6,
              materials: [{ material: 'metallic_hydrogen', weight: 100 }],
              patchiness: 0,
            },
          ],
          rings: {
            innerRadiusFrac: 1.3,
            outerRadiusFrac: 1.72,
            thicknessVoxels: 1,
            density: 0.85,
            tiltDeg: [10, 30],
            materials: [{ material: 'water', weight: 100 }],
          },
        },
        planet('outer_ice', 7.5, 94, 'ice_crystal', 'olivine', 0.6),
      ],
      belt: {
        nameKo: '소행성대',
        innerRadiusVoxels: 99,
        outerRadiusVoxels: 110,
        thicknessVoxels: 3,
        targetVoxels: 2600,
        materials: [
          { material: 'carbonaceous_chondrite', weight: 45 },
          { material: 'olivine', weight: 25 },
          { material: 'iron_nickel', weight: 20 },
          { material: 'water', weight: 7 },
          { material: 'platinum_group', weight: 3 },
        ],
      },
    },
    budget: { durability: 78697.90625, price: 104914, voxels: 945 },
    resourceScale: 1,
    hpScale: 1385489631117.09,
    valueScale: 114.13141248032,
    siteCostMult: 2200,
    reheatRate: 0.02,
    targetClearSec: 178,
  },

  // ═══════════════════════════ Tier 6 — 은하 ═══════════════════════════
  {
    id: 'spiral_galaxy',
    realMassKg: 1.5e42,
    realRadiusKm: 4.73e17,
    tier: 6,
    nameKo: '나선 은하',
    nameEn: 'Spiral Galaxy',
    spectralCode: 'SBbc',
    archetype: 'galaxy_spiral',
    gridSize: 125, latticeScale: 2.1,
    initialTempK: 80,
    ambientTempK: 80,
    baseRewardCredits: 6075000000,
    licenseXp: 3200,
    unlockLicenseLevel: 11,
    alienChance: 0.5,
    allowedAlienTraits: ['lithovore', 'entropy_eater', 'predator', 'breeder', 'void_leech'],
    alienCount: [4, 8],
    hasCitiesChance: 0,
    hasRingsChance: 0,
    compositionSummaryKo:
      '늙은 별이 뭉친 중앙 팽대부, 성단과 분홍빛 성운이 늘어선 나선팔 2개, 팔 사이의 먼지 띠, 은하를 붙들고 있는 암흑 물질 필라멘트, 그리고 중심의 초대질량 블랙홀. 성단 48 K → 성운 가스 10 K → 암흑 물질·사건의 지평선 0.01 K 순으로 언다. 미동결 상태로도 철거할 수 있다.',
    demolitionOrderReasonKo:
      '초공간 우회도로 본선(왕복 8차로)이 원반면을 관통함. 나선팔의 회전은 "진행 방향 역주행"으로 단속됨.',
    blurbKo: '별 2,000억 개짜리 바람개비. 한 바퀴 도는 데 2억 년이 넘게 걸린다.',
    structure: {
      kind: 'galaxy', shapeSize: 59, shape: 'spiral',
      morphology: 'spiral',
      radiusFrac: 0.95,
      diskThicknessVoxels: 3,
      bulgeRadiusVoxels: 4,
      armCount: 2,
      armWindingTurns: 1.25,
      armWidthVoxels: 3,
      blackHoleRadiusVoxels: 1.7,
      tiltDeg: [15, 35],
      components: [
        {
          id: 'bulge',
          nameKo: '중앙 팽대부',
          targetVoxels: 240,
          materials: [
            { material: 'star_cluster', weight: 70 },
            { material: 'stellar_plasma', weight: 20 },
            { material: 'nebula_gas', weight: 10 },
          ],
        },
        {
          id: 'arms',
          nameKo: '나선팔',
          targetVoxels: 640,
          materials: [
            { material: 'star_cluster', weight: 46 },
            { material: 'nebula_gas', weight: 40 },
            { material: 'stellar_plasma', weight: 14 },
          ],
        },
        {
          id: 'disk',
          nameKo: '팔 사이 원반과 먼지 띠',
          targetVoxels: 300,
          materials: [
            { material: 'nebula_gas', weight: 58 },
            { material: 'star_cluster', weight: 24 },
            { material: 'regolith', weight: 18 },
          ],
        },
        {
          id: 'halo_filaments',
          nameKo: '암흑 물질 헤일로',
          targetVoxels: 260,
          materials: [{ material: 'dark_matter', weight: 100 }],
        },
        {
          id: 'globulars',
          nameKo: '헤일로 구상 성단',
          targetVoxels: 40,
          materials: [{ material: 'star_cluster', weight: 100 }],
        },
        {
          id: 'accretion_disk',
          nameKo: '강착 원반',
          targetVoxels: 28,
          materials: [{ material: 'fusion_core_plasma', weight: 100 }],
        },
      ],
    },
    resourceScale: 0.448380226432,
    hpScale: 6.25324387026e+14,
    valueScale: 4295.336334957,
    siteCostMult: 550000,
    reheatRate: 0.03,
    targetClearSec: 240,
  },
  {
    id: 'ring_galaxy',
    realMassKg: 1.3e42,
    realRadiusKm: 5.68e17,
    tier: 6,
    nameKo: '고리 은하',
    nameEn: 'Ring Galaxy',
    spectralCode: '(RG) Hoag-type',
    archetype: 'galaxy_ring',
    gridSize: 127, latticeScale: 2.15,
    initialTempK: 80,
    ambientTempK: 80,
    baseRewardCredits: 6075000000,
    licenseXp: 3200,
    unlockLicenseLevel: 11,
    alienChance: 0.5,
    allowedAlienTraits: ['sonic_burrower', 'entropy_eater', 'frost_mite', 'breeder', 'boomer', 'quantum_slime'],
    alienCount: [4, 8],
    hasCitiesChance: 0,
    hasRingsChance: 0,
    compositionSummaryKo:
      '노란 늙은 별의 구형 핵, 거의 텅 빈 틈, 그리고 젊고 푸른 성단이 이룬 완벽한 고리. 1950년 아서 호그가 발견한 호그 천체가 원형이며 형성 원인은 아직도 합의되지 않았다. 틈 사이로 더 먼 고리 은하가 하나 더 보인다는 점이 상황을 악화시킨다.',
    demolitionOrderReasonKo:
      '회전교차로로 준공되었으나 진출입로가 없음. 구조 변경 허가 없이 6억 년간 공회전한 사실이 적발됨.',
    blurbKo: '가운데가 뚫린 은하. 누가 뚫었는지는 아무도 모른다.',
    structure: {
      kind: 'galaxy', shapeSize: 59, shape: 'hoag_ring',
      morphology: 'ring',
      radiusFrac: 0.92,
      diskThicknessVoxels: 3,
      bulgeRadiusVoxels: 3.6,
      ringInnerVoxels: 9.8,
      ringOuterVoxels: 14.2,
      blackHoleRadiusVoxels: 1.7,
      tiltDeg: [20, 40],
      components: [
        {
          id: 'bulge',
          nameKo: '노란 중심핵',
          targetVoxels: 170,
          materials: [
            { material: 'star_cluster', weight: 60 },
            { material: 'stellar_plasma', weight: 40 },
          ],
        },
        {
          id: 'ring',
          nameKo: '푸른 성단 고리',
          targetVoxels: 820,
          materials: [
            { material: 'star_cluster', weight: 54 },
            { material: 'nebula_gas', weight: 36 },
            { material: 'stellar_plasma', weight: 10 },
          ],
        },
        {
          id: 'halo_filaments',
          nameKo: '암흑 물질 헤일로',
          targetVoxels: 240,
          materials: [{ material: 'dark_matter', weight: 100 }],
        },
        {
          id: 'accretion_disk',
          nameKo: '강착 원반',
          targetVoxels: 24,
          materials: [{ material: 'fusion_core_plasma', weight: 100 }],
        },
      ],
    },
    resourceScale: 0.439576541265,
    hpScale: 5.45354398556e+14,
    valueScale: 3768.235978356,
    siteCostMult: 550000,
    reheatRate: 0.03,
    targetClearSec: 240,
  },
  {
    id: 'elliptical_galaxy',
    realMassKg: 8e42,
    realRadiusKm: 6.1e17,
    tier: 6,
    nameKo: '타원 은하',
    nameEn: 'Elliptical Galaxy',
    spectralCode: 'E4 (cD)',
    archetype: 'galaxy_elliptical',
    gridSize: 99, latticeScale: 1.65,
    initialTempK: 80,
    ambientTempK: 80,
    baseRewardCredits: 6075000000,
    licenseXp: 3200,
    unlockLicenseLevel: 11,
    alienChance: 0.5,
    allowedAlienTraits: ['entropy_eater', 'predator', 'boomer', 'void_leech'],
    alienCount: [4, 8],
    hasCitiesChance: 0,
    hasRingsChance: 0,
    compositionSummaryKo:
      '가스를 거의 다 써 버려 새 별이 태어나지 않는, 늙고 붉은 별들의 거대한 럭비공. 암흑 물질 비중이 높고 구상 성단을 1만 개 넘게 거느린다. 중심 블랙홀은 태양 질량의 수십억 배이며 5,000 광년 길이의 상대론적 제트를 뿜는다. M87이 원형이다.',
    demolitionOrderReasonKo:
      '주변 은하 수십 개를 무단 흡수 합병한 결과 필지 경계가 불명확해짐. 지적 재조사 대신 일괄 말소 결정.',
    blurbKo: '은하들의 은하. 이웃을 잡아먹고 커졌으며 지금은 소화 중이다.',
    structure: {
      kind: 'galaxy', shapeSize: 59, shape: 'elliptical',
      morphology: 'elliptical',
      radiusFrac: 0.9,
      diskThicknessVoxels: 0,
      bulgeRadiusVoxels: 0,
      axisRatio: [1, 0.74, 0.66],
      blackHoleRadiusVoxels: 2.2,
      tiltDeg: [15, 45],
      components: [
        {
          id: 'ellipsoid',
          nameKo: '항성 타원체',
          targetVoxels: 1150,
          materials: [
            { material: 'star_cluster', weight: 78 },
            { material: 'stellar_plasma', weight: 17 },
            { material: 'nebula_gas', weight: 5 },
          ],
        },
        {
          id: 'halo_filaments',
          nameKo: '암흑 물질 헤일로',
          targetVoxels: 360,
          materials: [{ material: 'dark_matter', weight: 100 }],
        },
        {
          id: 'globulars',
          nameKo: '구상 성단 무리',
          targetVoxels: 80,
          materials: [{ material: 'star_cluster', weight: 100 }],
        },
        {
          id: 'accretion_disk',
          nameKo: '강착 원반',
          targetVoxels: 30,
          materials: [{ material: 'fusion_core_plasma', weight: 100 }],
        },
        {
          id: 'jet',
          nameKo: '상대론적 제트',
          targetVoxels: 22,
          materials: [{ material: 'fusion_core_plasma', weight: 100 }],
        },
      ],
    },
    resourceScale: 0.466309162975,
    hpScale: 7.71295467868e+14,
    valueScale: 4525.132310595,
    siteCostMult: 550000,
    reheatRate: 0.03,
    targetClearSec: 240,
  },

  // ════════════════════════ 추가 천체 카탈로그 (7종) ════════════════════════
  {
    id: 'pyrite_asteroid',
    realMassKg: 4.1e11,
    realRadiusKm: 0.29,
    tier: 1,
    nameKo: '황철석 바보금 소행성',
    nameEn: 'Pyrite Glint Asteroid',
    spectralCode: 'P-Glint',
    archetype: 'asteroid',
    gridSize: 11,
    initialTempK: 185,
    ambientTempK: 185,
    baseRewardCredits: 750,
    licenseXp: 100,
    unlockLicenseLevel: 2,
    alienChance: 0.45,
    allowedAlienTraits: ['metallic_gleaner', 'lithovore'],
    alienCount: [2, 3],
    hasCitiesChance: 0,
    hasRingsChance: 0,
    compositionSummaryKo:
      '흑요석 유리 껍질 아래 황철석(FeS₂)이 듬뿍 박혀 있어 멀리서 보면 황금 소행성처럼 빛난다. 곳곳에 비스무트 계단 결정 광맥이 숨어 있다.',
    demolitionOrderReasonKo:
      '야간 비행을 하던 화물선 조종사들이 금맥으로 착각해 무단 정차하는 사고가 월 18건 발생함.',
    blurbKo: '겉보기는 눈부신 황금 노다지인데 정산서는 냉정한 황철석 시세로 찍혀 나온다. 그나마 틈새의 비스무트 계단 결정이 위안거리다.',
    structure: {
      kind: 'single',
      shape: 'potato',
      radiusFrac: 0.78,
      lumpiness: 0.28,
      fillFactor: 0.85,
      craters: [2, 3],
      layers: [
        {
          id: 'glass_crust',
          nameKo: '흑요석 유리 표피',
          rMin: 0.72,
          rMax: 1,
          materials: [
            { material: 'obsidian_glass', weight: 65 },
            { material: 'regolith', weight: 35 },
          ],
          patchiness: 0.45,
        },
        {
          id: 'pyrite_core',
          nameKo: '황철석-현무암 체',
          rMin: 0,
          rMax: 0.72,
          materials: [
            { material: 'pyrite_vein', weight: 65 },
            { material: 'basalt', weight: 35 },
          ],
          patchiness: 0.65,
        },
      ],
      veins: [{ material: 'bismuth_crystal', count: [2, 3], length: [3, 4], rMin: 0.15, rMax: 0.85 }],
    },
    resourceScale: 5.89413698630137,
    hpScale: 618.433451350586,
    valueScale: 2.23413475944814,
    siteCostMult: 1,
    reheatRate: 0.01,
    targetClearSec: 104,
  },
  {
    id: 'sulfur_moon',
    realMassKg: 8.93e22,
    realRadiusKm: 1821,
    tier: 2,
    nameKo: '용융 유황 화산 위성',
    nameEn: 'Molten Sulfur Moon',
    spectralCode: 'Io-Ⅱ',
    archetype: 'lava_planet',
    gridSize: 23,
    initialTempK: 460,
    ambientTempK: 460,
    baseRewardCredits: 5200,
    licenseXp: 220,
    unlockLicenseLevel: 3,
    alienChance: 0.65,
    allowedAlienTraits: ['thermovore', 'boomer', 'lithovore'],
    alienCount: [3, 6],
    hasCitiesChance: 0,
    hasRingsChance: 0,
    compositionSummaryKo:
      '검은 현무암과 흑요석 섬 사이로 460 K의 뜨거운 용융 유황 바다가 출렁이는 위성. 388 K 아래로만 식혀도 바다가 통째로 노란 유황 결정으로 굳는다.',
    demolitionOrderReasonKo:
      '모행성 기조력에 의한 유황 냄새가 성간 항로 2 AU까지 퍼져 환경 민원이 폭주함.',
    blurbKo: '유황 냄새가 궤도 너머까지 진동하는 화산 위성. 온도를 조금만 내려도 펄펄 끓던 유황 바다가 샛노란 고체 사탕처럼 굳어 곡괭이질이 수월해진다.',
    structure: {
      kind: 'single',
      shape: 'sphere',
      radiusFrac: 0.85,
      lumpiness: 0.07,
      fillFactor: 1,
      layers: [
        {
          id: 'obsidian_crust',
          nameKo: '유황-흑요석 지각',
          rMin: 0.72,
          rMax: 1,
          materials: [
            { material: 'basalt', weight: 45 },
            { material: 'obsidian_glass', weight: 30 },
            { material: 'sulfur', weight: 25 },
          ],
          patchiness: 0.6,
        },
        {
          id: 'mantle',
          nameKo: '규산염-마그마 맨틀',
          rMin: 0.3,
          rMax: 0.72,
          materials: [
            { material: 'olivine', weight: 55 },
            { material: 'magma', weight: 45 },
          ],
          patchiness: 0.65,
        },
        {
          id: 'core',
          nameKo: '황화철 핵',
          rMin: 0,
          rMax: 0.3,
          materials: [{ material: 'iron_nickel', weight: 100 }],
          patchiness: 0,
        },
      ],
      ocean: { material: 'liquid_sulfur', coverage: 0.45, depthVoxels: 1, distribution: 'global' },
      atmosphere: { material: 'carbon_dioxide', thicknessVoxels: 1, coverage: 0.14 },
    },
    resourceScale: 0.535267503498091,
    hpScale: 1185.37622898977,
    valueScale: 0.494377470022392,
    siteCostMult: 5,
    reheatRate: 0.014,
    targetClearSec: 140,
  },
  {
    id: 'crystal_planet',
    realMassKg: 4.4e24,
    realRadiusKm: 5900,
    tier: 2,
    nameKo: '고압 수정 유물 행성',
    nameEn: 'Crystal Monolith World',
    spectralCode: 'Cr-IX',
    archetype: 'desert_planet',
    gridSize: 25,
    initialTempK: 150,
    ambientTempK: 150,
    baseRewardCredits: 7200,
    licenseXp: 220,
    unlockLicenseLevel: 4,
    alienChance: 0.65,
    allowedAlienTraits: ['frost_mite', 'metallic_gleaner', 'lithovore'],
    alienCount: [3, 6],
    hasCitiesChance: 0,
    hasRingsChance: 0,
    compositionSummaryKo:
      '상온에서도 녹지 않는 고압 얼음 VII 지각과 탄화규소·다이아몬드 맨틀, 그리고 곳곳에 박힌 1:4:9 비율의 미확인 검은 석판으로 이루어진 보석 행성.',
    demolitionOrderReasonKo:
      '무단 설치된 정체불명 검은 석판에서 440 Hz 라(A)음이 끊임없이 울려 인접 별자리 수면권을 침해함.',
    blurbKo: '전 구역이 단단한 결정질 고체라 냉각기 없이 곧바로 착공할 수 있다. 곳곳에 박힌 미확인 검은 석판은 고고학회 대신 고철 경매장으로 직행한다.',
    structure: {
      kind: 'single',
      shape: 'sphere',
      radiusFrac: 0.82,
      lumpiness: 0.08,
      fillFactor: 1,
      layers: [
        {
          id: 'crystal_crust',
          nameKo: '고압 얼음-석영 표층',
          rMin: 0.7,
          rMax: 1,
          materials: [
            { material: 'ice_crystal', weight: 60 },
            { material: 'quartz', weight: 40 },
          ],
          patchiness: 0.6,
        },
        {
          id: 'carbide_mantle',
          nameKo: '탄화규소-다이아몬드 맨틀',
          rMin: 0.3,
          rMax: 0.7,
          materials: [
            { material: 'silicon_carbide', weight: 55 },
            { material: 'diamond', weight: 25 },
            { material: 'bridgmanite', weight: 20 },
          ],
          patchiness: 0.55,
        },
        {
          id: 'core',
          nameKo: '고밀도 철 핵',
          rMin: 0,
          rMax: 0.3,
          materials: [{ material: 'dense_iron_core', weight: 100 }],
          patchiness: 0,
        },
      ],
      polarCaps: { materials: [{ material: 'ice_crystal', weight: 100 }], minLatitudeDeg: 65, thicknessVoxels: 1 },
      veins: [
        { material: 'bismuth_crystal', count: [3, 5], length: [4, 7], rMin: 0.4, rMax: 0.95 },
        { material: 'ancient_monolith', count: [2, 3], length: [2, 4], rMin: 0.55, rMax: 1 },
      ],
    },
    resourceScale: 0.589732677178718,
    hpScale: 82864.1296810916,
    valueScale: 0.446149925969852,
    siteCostMult: 5,
    reheatRate: 0.01,
    targetClearSec: 149,
  },
  {
    id: 'superfluid_giant',
    realMassKg: 9.1e25,
    realRadiusKm: 23400,
    tier: 3,
    nameKo: '초유체 헬륨 거인',
    nameEn: 'Superfluid Helium Giant',
    spectralCode: 'He-Ⅱg',
    archetype: 'ice_giant',
    gridSize: 45,
    initialTempK: 55,
    ambientTempK: 55,
    baseRewardCredits: 52000,
    licenseXp: 420,
    unlockLicenseLevel: 6,
    alienChance: 0.6,
    allowedAlienTraits: ['frost_mite', 'entropy_eater', 'breeder'],
    alienCount: [4, 8],
    hasCitiesChance: 0,
    hasRingsChance: 0.6,
    compositionSummaryKo:
      '수소 외피 아래 2.17 K에서 점성 0이 되는 초유체 헬륨 바다와 고압 얼음 VII 핵을 품은 거대 행성. 서리 진드기나 다이슨 계열 냉각 없이는 헬륨이 벽을 타고 탈출한다.',
    demolitionOrderReasonKo:
      '성간 파이프라인에서 누설된 헬륨 구름이 뭉쳐 불법 무허가 가스 행성으로 자체 등재됨.',
    blurbKo: '2.17 K 아래로 얼려야 겨우 얌전해지는 초유체 거인. 냉각을 미루면 헬륨이 현장 바지선 벽면을 타고 탈출하므로 냉방비보다 경비비가 더 든다.',
    structure: {
      kind: 'single',
      shape: 'oblate',
      radiusFrac: 0.77,
      polarRatio: 0.89,
      lumpiness: 0.03,
      fillFactor: 0.92,
      layers: [
        {
          id: 'outer_h_he',
          nameKo: '희박 수소-성운 외피',
          rMin: 0.62,
          rMax: 1,
          materials: [
            { material: 'hydrogen_helium', weight: 75 },
            { material: 'nebula_gas', weight: 25 },
          ],
          patchiness: 0.5,
        },
        {
          id: 'superfluid_mantle',
          nameKo: '초유체 헬륨-암모니아 층',
          rMin: 0.28,
          rMax: 0.62,
          materials: [
            { material: 'superfluid_helium', weight: 65 },
            { material: 'ammonia', weight: 35 },
          ],
          patchiness: 0.45,
        },
        {
          id: 'ice_core',
          nameKo: '고압 얼음 VII 핵',
          rMin: 0,
          rMax: 0.28,
          materials: [
            { material: 'ice_crystal', weight: 65 },
            { material: 'diamond', weight: 35 },
          ],
          patchiness: 0.35,
        },
      ],
      rings: {
        innerRadiusFrac: 1.12,
        outerRadiusFrac: 1.26,
        thicknessVoxels: 1,
        density: 0.36,
        tiltDeg: [15, 35],
        materials: [
          { material: 'ice_crystal', weight: 65 },
          { material: 'water', weight: 35 },
        ],
      },
      bands: { tintHexes: ['#dff6ff', '#a8d5ff', '#eef9ff'], bandCount: 6, turbulence: 0.22, stormSpots: [1, 2] },
    },
    resourceScale: 0.169696216341756,
    hpScale: 18677923.3460304,
    valueScale: 0.338417972213147,
    siteCostMult: 35,
    reheatRate: 0.016,
    targetClearSec: 173,
  },
  {
    id: 'neutron_star',
    realMassKg: 2.8e30,
    realRadiusKm: 12,
    tier: 4,
    nameKo: '펄서 중성자별',
    nameEn: 'Millimeter Pulsar',
    spectralCode: 'PSR J042',
    archetype: 'star',
    gridSize: 177,
    initialTempK: 8500,
    ambientTempK: 8500,
    baseRewardCredits: 360000,
    licenseXp: 700,
    unlockLicenseLevel: 8,
    alienChance: 0.45,
    allowedAlienTraits: ['thermovore', 'sonic_burrower'],
    alienCount: [3, 6],
    hasCitiesChance: 0,
    hasRingsChance: 0,
    compositionSummaryKo: '중성자별의 뉴트로늄 핵과 단단한 지각 위로 제트가 솟는다. 강착 원반 밖에는 암석 행성이 남아 있다.',
    demolitionOrderReasonKo: '펄스 빔이 인접 도로의 단속 카메라를 교란해 항성계 전역에 철거 명령이 내려짐.',
    blurbKo: '딸린 행성까지 다 합쳐도 가운데 작은 별보다 가볍다.',
    structure: {
      ...singleStar,
      star: primary(11, [0xffffff, 0x72d6ff, 0x325aff], [
        { ...region('핵파스타 지각', 'neutron_crust')[0], rMin: 0.82 }, { ...region('핵', 'neutronium')[0], rMax: 0.82 }]),
      planets: [planet('b', 8, 50, 'basalt', 'iron_nickel'), planet('c', 8.5, 66, 'basalt', 'iron_nickel', 0.8)],
      belt: rubble(77, 86, 1800), fixedFeatures: ['relativistic_jets', 'accretion_disk'], bannedFeatures: ['planetary_disk'],
    },
    paletteOverrides: {
      fusion_core_plasma: { colorHex: '#9be7ff', emissiveHex: '#5ce1e6', frozenColorHex: '#dff8ff' },
    },
    budget: { durability: 374410.71875, price: 542001, voxels: 4040 },
    resourceScale: 1,
    hpScale: 16072087420.4406,
    valueScale: 6.90353602838001,
    siteCostMult: 260,
    reheatRate: 0.024,
    targetClearSec: 180,
  },
  {
    id: 'binary_system',
    realMassKg: 7.4e30,
    realRadiusKm: 6.2e9,
    tier: 5,
    nameKo: '쌍성 유물 행성계',
    nameEn: 'Binary Monolith Star System',
    spectralCode: 'G5 V + K2 V',
    archetype: 'star_system',
    gridSize: 225,
    initialTempK: 5200,
    ambientTempK: 5200,
    baseRewardCredits: 3400000,
    licenseXp: 1100,
    unlockLicenseLevel: 10,
    alienChance: 1,
    allowedAlienTraits: ['intelligent', 'metallic_gleaner', 'sonic_burrower', 'thermovore', 'chrono_turtle', 'bureaucrat_crab'],
    alienCount: [7, 11],
    hasCitiesChance: 1,
    hasRingsChance: 1,
    compositionSummaryKo:
      '쌍성계 중심별과 동반성 적색 왜성, 용융 유황 위성, 검은 석판 도시를 세운 거주 행성, 그리고 비스무트 소행성대가 얽힌 복합 사업 지구.',
    demolitionOrderReasonKo:
      '쌍성이 서로를 돌며 궤도 권리금을 이중 청구해 은하 등기소가 통폐합 철거를 결정함.',
    blurbKo: '항성이 둘이라 난방은 두 배로 과하고, 문명 행성에는 정체불명의 검은 석판 빌딩이 즐비하다. 일조권 분쟁은 쌍성을 함께 치워 해결한다.',
    structure: {
      ...inhabitedSystem, fixedFeatures: ['mass_transfer'], bannedFeatures: ['shkadov_mirror'],
      planeTiltDeg: [10, 26],
      minAngularSeparationDeg: 78,
      star: {
        id: 'primary_star',
        nameKo: '주성 (황색 항성)',
        role: 'star',
        radiusVoxels: 12.5, photosphere: [0xfffbe8, 0xffe08a, 0xffb347],
        orbitRadiusVoxels: 0,
        spawnChance: 1,
        layers: [
          {
            id: 'photosphere',
            nameKo: '광구',
            rMin: 0.45,
            rMax: 1,
            materials: [{ material: 'stellar_plasma', weight: 100 }],
            patchiness: 0,
          },
          {
            id: 'core',
            nameKo: '노심',
            rMin: 0,
            rMax: 0.45,
            materials: [{ material: 'fusion_core_plasma', weight: 100 }],
            patchiness: 0,
          },
        ],
      },
      planets: [
        {
          id: 'companion_dwarf',
          nameKo: '동반성 (적색 왜성)',
          role: 'star',
          radiusVoxels: 9.5, photosphere: [0xffb27a, 0xf0552a, 0x8c1f14],
          orbitRadiusVoxels: 44,
          spawnChance: 1,
          layers: [
            {
              id: 'photosphere',
              nameKo: '대류 플라스마',
              rMin: 0.35,
              rMax: 1,
              materials: [{ material: 'stellar_plasma', weight: 100 }],
              patchiness: 0,
            },
            {
              id: 'core',
              nameKo: '노심',
              rMin: 0,
              rMax: 0.35,
              materials: [{ material: 'fusion_core_plasma', weight: 100 }],
              patchiness: 0,
            },
          ],
        },
        {
          id: 'sulfur_planet',
          nameKo: '유황 위성',
          role: 'planet',
          radiusVoxels: 8,
          orbitRadiusVoxels: 68,
          spawnChance: 1,
          layers: [
            {
              id: 'crust',
              nameKo: '유황-흑요석 지각',
              rMin: 0.55,
              rMax: 1,
              materials: [
                { material: 'obsidian_glass', weight: 55 },
                { material: 'sulfur', weight: 45 },
              ],
              patchiness: 0.92,
            },
            {
              id: 'core',
              nameKo: '금속 핵',
              rMin: 0,
              rMax: 0.55,
              materials: [{ material: 'dense_iron_core', weight: 100 }],
              patchiness: 0,
            },
          ],
          ocean: { material: 'liquid_sulfur', coverage: 0.5, depthVoxels: 1, distribution: 'global' },
        },
        {
          id: 'monolith_habitat',
          nameKo: '석판 거주 행성',
          role: 'planet',
          radiusVoxels: 9,
          orbitRadiusVoxels: 86,
          spawnChance: 1,
          inhabited: true,
          layers: [
            {
              id: 'crust',
              nameKo: '결정 지각',
              rMin: 0.6,
              rMax: 1,
              materials: [
                { material: 'ice_crystal', weight: 55 },
                { material: 'biosphere', weight: 45 },
              ],
              patchiness: 0.92,
            },
            {
              id: 'core',
              nameKo: '고압 핵',
              rMin: 0,
              rMax: 0.6,
              materials: [{ material: 'silicon_carbide', weight: 100 }],
              patchiness: 0,
            },
          ],
          cities: {
            blockMaterial: 'ancient_monolith',
            coreMaterial: 'tech_core',
            clusters: [5, 7],
            towersPerCluster: [4, 7],
            maxHeightVoxels: 4,
            coresPerCluster: 2,
          },
          rings: {
            innerRadiusFrac: 1.25,
            outerRadiusFrac: 1.5,
            thicknessVoxels: 1,
            density: 0.5,
            tiltDeg: [10, 28],
            materials: [{ material: 'bismuth_crystal', weight: 100 }],
          },
        },
      ],
      belt: {
        nameKo: '비스무트 소행성대',
        innerRadiusVoxels: 99,
        outerRadiusVoxels: 110,
        thicknessVoxels: 3,
        targetVoxels: 2200,
        materials: [
          { material: 'obsidian_glass', weight: 40 },
          { material: 'pyrite_vein', weight: 30 },
          { material: 'bismuth_crystal', weight: 20 },
          { material: 'ancient_monolith', weight: 10 },
        ],
      },
    },
    budget: { durability: 73595.8125, price: 105786, voxels: 932 },
    resourceScale: 1,
    hpScale: 15067050639328.2,
    valueScale: 258.57916461525,
    siteCostMult: 2200,
    reheatRate: 0.022,
    targetClearSec: 186,
  },
  {
    id: 'quasar_galaxy',
    realMassKg: 4.2e42,
    realRadiusKm: 7.4e17,
    tier: 6,
    nameKo: '활동성 퀘이사 은하',
    nameEn: 'Active Quasar Ring Galaxy',
    spectralCode: 'QSO-42',
    archetype: 'galaxy_ring',
    gridSize: 119, latticeScale: 2,
    initialTempK: 140,
    ambientTempK: 140,
    baseRewardCredits: 6075000000,
    licenseXp: 3200,
    unlockLicenseLevel: 11,
    alienChance: 0.55,
    allowedAlienTraits: ['entropy_eater', 'thermovore', 'metallic_gleaner', 'boomer', 'void_leech'],
    alienCount: [4, 8],
    hasCitiesChance: 0,
    hasRingsChance: 0,
    compositionSummaryKo:
      '거대 활동성 블랙홀이 강착 원반과 양극 상대론적 제트를 뿜어내는 퀘이사 은하. 핵파스타 팽대부와 초유체 헬륨·암흑 물질 고리를 전부 동결해 철거해야 한다.',
    demolitionOrderReasonKo:
      '상대론적 제트 광량이 은하 옥외광고 조도 상한치의 40억 배를 초과해 강제 소등 조치됨.',
    blurbKo: '우주에서 가장 눈부신 민폐 은하. 이웃 은하단까지 눈뽕을 쏘아 대는 상대론적 제트와 강착 원반부터 얼려 끄는 것이 현장 매뉴얼 1항이다.',
    structure: {
      kind: 'galaxy', shapeSize: 59, shape: 'quasar',
      morphology: 'ring',
      radiusFrac: 0.92,
      diskThicknessVoxels: 3,
      bulgeRadiusVoxels: 3.8,
      ringInnerVoxels: 9.8,
      ringOuterVoxels: 14.2,
      blackHoleRadiusVoxels: 2.0,
      tiltDeg: [18, 38],
      components: [
        {
          id: 'bulge',
          nameKo: '초고밀도 팽대부',
          targetVoxels: 180,
          materials: [
            { material: 'star_cluster', weight: 55 },
            { material: 'neutron_crust', weight: 45 },
          ],
        },
        {
          id: 'ring',
          nameKo: '초유체 성단 고리',
          targetVoxels: 760,
          materials: [
            { material: 'star_cluster', weight: 52 },
            { material: 'nebula_gas', weight: 28 },
            { material: 'superfluid_helium', weight: 20 },
          ],
        },
        {
          id: 'halo_filaments',
          nameKo: '암흑 물질 헤일로',
          targetVoxels: 280,
          materials: [{ material: 'dark_matter', weight: 100 }],
        },
        {
          id: 'accretion_disk',
          nameKo: '퀘이사 강착 원반',
          targetVoxels: 36,
          materials: [{ material: 'fusion_core_plasma', weight: 100 }],
        },
        {
          id: 'jet',
          nameKo: '쌍극 상대론적 제트',
          targetVoxels: 36,
          materials: [
            { material: 'fusion_core_plasma', weight: 60 },
            { material: 'stellar_plasma', weight: 40 },
          ],
        },
      ],
    },
    resourceScale: 0.425531914894,
    hpScale: 1.92671099643e+14,
    valueScale: 2277.067431555,
    siteCostMult: 550000,
    reheatRate: 0.032,
    targetClearSec: 240,
  },

  {
    id: 'hot_jupiter', tier: 3, unlockLicenseLevel: 5, archetype: 'gas_giant',
    nameKo: '뜨거운 목성', nameEn: 'Hot Jupiter', spectralCode: 'HJ',
    realMassKg: 1.8e+27, realRadiusKm: 78000, gridSize: 47,
    initialTempK: 1350, ambientTempK: 1350, reheatRate: 0.015,
    baseRewardCredits: 50000, licenseXp: 420,
    resourceScale: 0.135683184625763,
    hpScale: 577255.471169112, valueScale: 0.2713304881915, siteCostMult: 35, targetClearSec: 150,
    alienChance: 0.36, allowedAlienTraits: ['thermovore', 'entropy_eater', 'boomer'], alienCount: [1, 3],
    hasCitiesChance: 0, hasRingsChance: 0,
    compositionSummaryKo: '항성에 바싹 붙은 수소-헬륨 외피 아래 액체 금속 수소가 흐른다. 표면 1,350 K로, 금속 수소는 45 K, 외피는 14 K에서 언다.', demolitionOrderReasonKo: '복사열로 인접 초공간 항로의 노면 표시가 녹아 내려 긴급 이설 대상에 편입됨.',
    blurbKo: '모항성에 너무 붙어 밤에도 대기가 펄펄 끓는 행성. 야근 수당은 열기와 무관하게 정액이다.',
    structure: {
      kind: 'single', shape: 'oblate', radiusFrac: 0.77, lumpiness: 0.04,
      fillFactor: 0.9, polarRatio: 0.9, layers: [
        { id: 'core', nameKo: '압축 핵', rMin: 0, rMax: 0.63, materials: [{ material: 'metallic_hydrogen', weight: 1 }], patchiness: 0.2 },
        { id: 'mantle', nameKo: '외층', rMin: 0.63, rMax: 1, materials: [{ material: 'hydrogen_helium', weight: 1 }], patchiness: 0.5 },
      ],
    },
  },
  {
    id: 'ringed_megagiant', tier: 3, unlockLicenseLevel: 6, archetype: 'gas_giant',
    nameKo: '대환 거대행성', nameEn: 'Ringed Megagiant', spectralCode: 'RG',
    realMassKg: 3.2e+27, realRadiusKm: 94000, gridSize: 47,
    initialTempK: 170, ambientTempK: 170, reheatRate: 0.015,
    baseRewardCredits: 55000, licenseXp: 420,
    resourceScale: 0.127464621404912,
    hpScale: 6198118.07231181, valueScale: 0.259956571437976, siteCostMult: 35, targetClearSec: 150,
    alienChance: 0.36, allowedAlienTraits: ['frost_mite', 'metallic_gleaner', 'bureaucrat_crab'], alienCount: [1, 3],
    hasCitiesChance: 0, hasRingsChance: 1,
    compositionSummaryKo: '거대한 적도 고리가 고압 얼음 VII 조각과 철-니켈 파편을 붙들고 있으며, 안쪽은 수소-헬륨 외피와 철-니켈 핵이다.', demolitionOrderReasonKo: '거대 고리의 줄무늬가 우회도로 차선과 헷갈려 오진입 민원이 폭주함.',
    blurbKo: '본체보다 고리 그림자가 먼저 시야를 가리는 거인. 고리 점용 면적만 별도 과세된다.',
    structure: {
      kind: 'single', shape: 'oblate', radiusFrac: 0.7, lumpiness: 0.04,
      fillFactor: 0.9, polarRatio: 0.9, layers: [
        { id: 'core', nameKo: '압축 핵', rMin: 0, rMax: 0.63, materials: [{ material: 'iron_nickel', weight: 1 }], patchiness: 0.2 },
        { id: 'mantle', nameKo: '외층', rMin: 0.63, rMax: 1, materials: [{ material: 'hydrogen_helium', weight: 1 }], patchiness: 0.5 },
      ],
      rings: { innerRadiusFrac: 1.12, outerRadiusFrac: 1.4, thicknessVoxels: 2, density: 0.62,
        tiltDeg: [9, 17], materials: [{ material: 'ice_crystal', weight: 4 }, { material: 'iron_nickel', weight: 1 }] },
    },
  },
  {
    id: 'white_dwarf', tier: 4, unlockLicenseLevel: 8, archetype: 'star',
    nameKo: '백색왜성', nameEn: 'White Dwarf', spectralCode: 'WD',
    realMassKg: 1.2e+30, realRadiusKm: 7100, gridSize: 177,
    initialTempK: 7500, ambientTempK: 7500, reheatRate: 0.015,
    baseRewardCredits: 352000, licenseXp: 700,
    budget: { durability: 129001.9375, price: 218277, voxels: 2903 },
    resourceScale: 1,
    hpScale: 48530164858.958, valueScale: 3.81475115047054, siteCostMult: 260, targetClearSec: 170,
    alienChance: 0.36, allowedAlienTraits: ['entropy_eater', 'thermovore', 'void_leech'], alienCount: [1, 3],
    hasCitiesChance: 0, hasRingsChance: 0,
    compositionSummaryKo: '결정화된 탄소 핵의 백색왜성을 조석 파편 원반이 감싸고 있다. 외곽의 얼음 행성도 회수 대상이다.', demolitionOrderReasonKo: '폐열 배출 허가 만료 후에도 궤도 잔해와 부속 행성을 방치함.',
    blurbKo: '퇴근하지 않은 별과 철수하지 않은 행성들. 원반 청소비는 별도다.',
    structure: {
      ...singleStar,
      star: primary(11.5, [0xffffff, 0xc2e2ff, 0x7b98de], [
        { ...region('압축 핵', 'diamond')[0], rMax: 0.75 }, { ...region('외층', 'stellar_plasma')[0], rMin: 0.75 }]),
      planets: [planet('b', 8, 50, 'ice_crystal', 'olivine'), planet('c', 8.5, 66, 'basalt', 'iron_nickel', 0.6)],
      belt: rubble(77, 86, 1500), fixedFeatures: ['debris_disk'], bannedFeatures: ['planetary_disk'],
    },
  },
  {
    id: 'pulsar_system', tier: 5, unlockLicenseLevel: 9, archetype: 'star_system',
    nameKo: '펄서 항성계', nameEn: 'Pulsar System', spectralCode: 'PSR',
    realMassKg: 3.1e+30, realRadiusKm: 200000000, gridSize: 225,
    initialTempK: 3200, ambientTempK: 3200, reheatRate: 0.015,
    baseRewardCredits: 3000000, licenseXp: 1100,
    budget: { durability: 317966.8125, price: 393910, voxels: 1032 },
    resourceScale: 1,
    hpScale: 2211812159987.61, valueScale: 156.60936654042, siteCostMult: 2200, targetClearSec: 175,
    alienChance: 1, allowedAlienTraits: ['intelligent', 'chrono_turtle', 'quantum_slime', 'metallic_gleaner'], alienCount: [1, 3],
    hasCitiesChance: 1, hasRingsChance: 0,
    compositionSummaryKo: '핵파스타 지각과 뉴트로늄으로 이루어진 펄서를 관측 기지와 금속질 잔해대가 공전한다.', demolitionOrderReasonKo: '밀리초 펄스 주기가 인접 항로 신호등의 점멸 주기와 겹쳐 추돌 위험이 제기됨.',
    blurbKo: '정확한 전파 맥박 사이로 관측선이 드나드는 현장. 시계 맞추기에는 좋지만 철거가 먼저다.',
    structure: {
      ...inhabitedSystem, fixedFeatures: ['relativistic_jets', 'accretion_disk'], planeTiltDeg: [6, 18], minAngularSeparationDeg: 65,
      star: {
        id: 'primary', nameKo: '펄서', role: 'star', radiusVoxels: 11, photosphere: [0xffffff, 0xb8dcff, 0x5f8cff],
        orbitRadiusVoxels: 0, spawnChance: 1, layers: region('중성자층', 'neutron_crust', 'neutronium'),
      },
      planets: [planet('draugr', 7, 52, 'basalt', 'iron_nickel'), {
        id: 'outpost', nameKo: '관측 기지', role: 'planet', radiusVoxels: 9, orbitRadiusVoxels: 72,
        spawnChance: 1, inhabited: true, cities: { ...CITY_DEFAULT, clusters: [5, 7], towersPerCluster: [5, 9], maxHeightVoxels: 4, coresPerCluster: 2 }, layers: region('기지 지반', 'basalt', 'tech_core'),
      }, planet('phobetor', 8, 88, 'ice_crystal', 'olivine')],
      belt: { nameKo: '펄서 잔해대', innerRadiusVoxels: 99, outerRadiusVoxels: 110,
        thicknessVoxels: 3, targetVoxels: 2200, materials: [{ material: 'iron_nickel', weight: 3 }, { material: 'silicon_carbide', weight: 1 }] },
    },
  },
  {
    id: 'trinary_system', tier: 5, unlockLicenseLevel: 10, archetype: 'star_system',
    nameKo: '삼중성계 분쟁 구역', nameEn: 'Hierarchical Trinary System', spectralCode: 'G2 V + A9 V + M3 V',
    realMassKg: 5.6e30, realRadiusKm: 6.8e9, gridSize: 225,
    initialTempK: 5800, ambientTempK: 5800, reheatRate: 0.022,
    baseRewardCredits: 3500000, licenseXp: 1100,
    budget: { durability: 105000, price: 150000, voxels: 1200 },
    resourceScale: 1,
    hpScale: 1.6e13, valueScale: 580, siteCostMult: 2200, targetClearSec: 178,
    alienChance: 1, allowedAlienTraits: ['intelligent', 'bureaucrat_crab', 'thermovore', 'metallic_gleaner', 'chrono_turtle'],
    alienCount: [7, 11], hasCitiesChance: 1, hasRingsChance: 0,
    compositionSummaryKo: '황색 주성과 청백색 동반성 사이로 플라스마가 흐른다. 그 바깥을 해양 도시가 들어선 행성과 적색 왜성이 돈다.',
    demolitionOrderReasonKo: '세 해가 번갈아 뜨면서 일조권과 그늘권 민원이 동시에 폭주해 항성계 일괄 철거가 의결됨.',
    blurbKo: '시청은 해가 지면 민원 접수를 마친다고 공지했다. 올해로 83년째 야근 중이다.',
    structure: {
      ...inhabitedSystem, fixedFeatures: ['mass_transfer'], planeTiltDeg: [12, 26], minAngularSeparationDeg: 60,
      star: { ...primary(11.5, [0xfff6d0, 0xffc247, 0xe8761e]), id: 'primary_star', nameKo: '주성 (황색 항성)' },
      planets: [
        { ...primary(8.5, [0xffffff, 0xb8dcff, 0x5f8cff]), id: 'companion_blue', nameKo: '근접 동반성 (청백 항성)', orbitRadiusVoxels: 38 },
        { ...primary(8, [0xffb27a, 0xf0552a, 0x8c1f14]), id: 'outer_dwarf', nameKo: '외곽 동반성 (적색 왜성)', orbitRadiusVoxels: 82 },
        {
          id: 'trinary_habitat', nameKo: '삼중성계 해양 도시', role: 'planet', radiusVoxels: 9, orbitRadiusVoxels: 62,
          spawnChance: 1, inhabited: true,
          layers: [{ ...region('대륙 지각', 'biosphere', 'basalt')[0], rMin: 0.55, patchiness: 0.92 },
            { ...region('금속 핵', 'dense_iron_core')[0], rMax: 0.55 }],
          ocean: { material: 'water', coverage: 0.6, depthVoxels: 1, distribution: 'global' },
          atmosphere: { material: 'air', thicknessVoxels: 1, coverage: 0.18 },
          cities: { ...CITY_DEFAULT, clusters: [5, 7], maxHeightVoxels: 4 },
        },
        { ...planet('outer_crystal', 7.5, 92, 'ice_crystal', 'quartz', 0.85), nameKo: '외곽 얼음 결정 행성' },
      ],
      belt: rubble(99, 110, 2200),
    },
  },
  {
    id: 'dyson_swarm_system', tier: 5, unlockLicenseLevel: 10, archetype: 'star_system',
    nameKo: '다이슨 군집 항성계', nameEn: 'Dyson Swarm System', spectralCode: 'DSS',
    realMassKg: 2e+30, realRadiusKm: 300000000, gridSize: 225,
    initialTempK: 3900, ambientTempK: 3900, reheatRate: 0.015,
    baseRewardCredits: 3300000, licenseXp: 1100,
    budget: { durability: 133205.53125, price: 192322, voxels: 1398 },
    resourceScale: 1,
    hpScale: 17872955648904.4, valueScale: 243.550575872047, siteCostMult: 2200, targetClearSec: 175,
    alienChance: 1, allowedAlienTraits: ['intelligent', 'bureaucrat_crab', 'metallic_gleaner', 'void_leech'], alienCount: [1, 3],
    hasCitiesChance: 1, hasRingsChance: 0,
    compositionSummaryKo: '중심 항성 둘레를 초합금 기술 코어와 탄화규소로 짠 집광 거울 띠가 감싸고, 그 바깥을 정비 기지가 공전한다.', demolitionOrderReasonKo: '무단 집광에 따른 항성 일조권 사용료 체납으로 압류 및 철거 명령이 확정됨.',
    blurbKo: '별빛이 거울 틈새로만 새어 나오는 공사 현장. 철거 후에는 고가 부품이 넉넉히 남는다.',
    structure: {
      ...inhabitedSystem, fixedFeatures: ['dyson_swarm'], megaCount: [0, 0.4, 0.6], planeTiltDeg: [6, 18], minAngularSeparationDeg: 65,
      star: {
        id: 'primary', nameKo: '집광 항성', role: 'star', radiusVoxels: 12, photosphere: [0xfffbe0, 0xffd257, 0xff8a2a],
        orbitRadiusVoxels: 0, spawnChance: 1, layers: region('광구', 'stellar_plasma', 'fusion_core_plasma'),
      },
      planets: [{
        id: 'outpost', nameKo: '관측 기지', role: 'planet', radiusVoxels: 9, orbitRadiusVoxels: 66,
        spawnChance: 1, inhabited: true, cities: { ...CITY_DEFAULT, clusters: [5, 7], towersPerCluster: [5, 9], maxHeightVoxels: 4, coresPerCluster: 2 }, layers: region('기지 지반', 'basalt', 'tech_core'),
      }, planet('strip_mine', 8.5, 86, 'basalt', 'iron_nickel')],
      belt: { nameKo: '궤도 집광 거울', innerRadiusVoxels: 99, outerRadiusVoxels: 110,
        thicknessVoxels: 2.4, targetVoxels: 1800, materials: [{ material: 'tech_core', weight: 3 }, { material: 'silicon_carbide', weight: 1 }] },
    },
  },
  {
    id: 'local_group', tier: 7, unlockLicenseLevel: 13, archetype: 'cluster',
    nameKo: '국부 은하군', nameEn: 'Local Group', spectralCode: 'LG',
    realMassKg: 4e+42, realRadiusKm: 50000000000000000000, gridSize: 125, latticeScale: 2.1,
    initialTempK: 70, ambientTempK: 70, reheatRate: 0.008,
    baseRewardCredits: 48600000000, licenseXp: 5400,
    resourceScale: 0.630362458414,
    hpScale: 3.58635292295e+15, valueScale: 38298.6378193, siteCostMult: 4400000, targetClearSec: 230,
    alienChance: 0.36, allowedAlienTraits: ['bureaucrat_crab', 'void_leech', 'entropy_eater', 'breeder'], alienCount: [1, 3],
    hasCitiesChance: 0, hasRingsChance: 0,
    compositionSummaryKo: '은하 핵들을 잇는 은하단 내 플라스마 다리 사이에 다이슨 집광판 잔해가 남아 있다.', demolitionOrderReasonKo: '인접 은하군 지적도 통폐합에 따라 기존 경계석과 은하를 일괄 회수함.',
    blurbKo: '이웃 은하들이 계약서 한 장에 묶여 올라왔다. 안드로메다와의 합병 일정은 본 공사가 앞당겼다.',
    structure: {
      kind: 'cluster', shapeSize: 59, shape: 'local_group', nodeCount: 4, nodeRadiusRange: [3.7, 4.6], spreadRadiusVoxels: 8,
      haloMaterial: 'icm_plasma', haloCoverage: 0.35, bridgeMaterial: 'icm_plasma', bridgeCount: 2,
      coreLayers: region('은하 핵', 'carbon_diamond_core', 'dyson_panel'), outerLayers: region('성단 외피', 'star_cluster', 'icm_plasma'),
    },
  },
  {
    id: 'virgo_cluster', tier: 7, unlockLicenseLevel: 13, archetype: 'cluster',
    nameKo: '처녀자리 은하단', nameEn: 'Virgo Cluster', spectralCode: 'VIR',
    realMassKg: 2e+45, realRadiusKm: 70000000000000000000, gridSize: 121, latticeScale: 2.05,
    initialTempK: 120, ambientTempK: 120, reheatRate: 0.008,
    baseRewardCredits: 48600000000, licenseXp: 5400,
    resourceScale: 0.608639296683,
    hpScale: 4.12189260821e+15, valueScale: 33547.9498475, siteCostMult: 4400000, targetClearSec: 230,
    alienChance: 0.36, allowedAlienTraits: ['void_leech', 'bureaucrat_crab', 'thermovore', 'predator'], alienCount: [1, 3],
    hasCitiesChance: 0, hasRingsChance: 0,
    compositionSummaryKo: '중심 거대 은하를 둘러싼 나선은하와 왜소은하 사이로 뜨거운 은하단 가스가 퍼져 있다.', demolitionOrderReasonKo: '은하단 공동 난방 배관의 관리 주체가 불명확해 안전 점검 대신 일괄 폐쇄함.',
    blurbKo: '은하 본체보다 은하 사이의 가스가 훨씬 뜨거운 곳. 냉각 설비 없이 들어가면 장부만 탄다.',
    structure: {
      kind: 'cluster', shapeSize: 59, shape: 'virgo', nodeCount: 6, nodeRadiusRange: [2.7, 3.5], spreadRadiusVoxels: 11.2,
      haloMaterial: 'icm_plasma', haloCoverage: 0.18, bridgeMaterial: 'dyson_panel', bridgeCount: 5,
      coreLayers: region('은하 핵', 'carbon_diamond_core', 'dyson_panel'), outerLayers: region('성단 외피', 'star_cluster', 'icm_plasma'),
    },
  },
  {
    id: 'bullet_cluster', tier: 7, unlockLicenseLevel: 14, archetype: 'cluster',
    nameKo: '총알 은하단', nameEn: 'Bullet Cluster', spectralCode: 'BUL',
    realMassKg: 3e+45, realRadiusKm: 80000000000000000000, gridSize: 131, latticeScale: 2.2,
    initialTempK: 190, ambientTempK: 190, reheatRate: 0.008,
    baseRewardCredits: 48600000000, licenseXp: 5400,
    resourceScale: 0.588347451856,
    hpScale: 3.76321830429e+15, valueScale: 25907.30071222, siteCostMult: 4400000, targetClearSec: 230,
    alienChance: 0.36, allowedAlienTraits: ['boomer', 'void_leech', 'quantum_slime', 'predator'], alienCount: [1, 3],
    hasCitiesChance: 0, hasRingsChance: 0,
    compositionSummaryKo: '두 은하단이 정면충돌하며 떨어져 나온 플라스마 다리와 탄소 다이아몬드 핵이 사방으로 뒤엉켜 있다.', demolitionOrderReasonKo: '대형 은하단 추돌 사고 현장의 통행 재개를 위해 잔해를 긴급 견인·철거함.',
    blurbKo: '은하와 가스가 제각각 흩어진 대형 사고 현장. 양측 과실 비율은 아직 합의되지 않았다.',
    structure: {
      kind: 'cluster', shapeSize: 59, shape: 'bullet', nodeCount: 5, nodeRadiusRange: [3.8, 4.8], spreadRadiusVoxels: 9,
      haloMaterial: 'icm_plasma', haloCoverage: 0.35, bridgeMaterial: 'carbon_diamond_core', bridgeCount: 4,
      coreLayers: region('은하 핵', 'carbon_diamond_core', 'dyson_panel'), outerLayers: region('성단 외피', 'star_cluster', 'icm_plasma'),
    },
  },
  {
    id: 'laniakea_filament', tier: 8, unlockLicenseLevel: 15, archetype: 'filament',
    nameKo: '라니아케아 필라멘트', nameEn: 'Laniakea Filament', spectralCode: 'LAN',
    realMassKg: 2e+47, realRadiusKm: 2.4e+21, gridSize: 149, latticeScale: 2.5,
    initialTempK: 25, ambientTempK: 25, reheatRate: 0.008,
    baseRewardCredits: 405000000000, licenseXp: 6710,
    resourceScale: 0.87206172618,
    hpScale: 2.39246040029e+16, valueScale: 71897.3045046, siteCostMult: 36000000, targetClearSec: 220,
    alienChance: 0.36, allowedAlienTraits: ['quantum_slime', 'void_leech', 'entropy_eater'], alienCount: [1, 3],
    hasCitiesChance: 0, hasRingsChance: 0,
    compositionSummaryKo: '여러 갈래의 우주 그물 가닥이 음질량 광석 교차점으로 모이며, 둘레에 액시온 안개가 드리워져 있다.', demolitionOrderReasonKo: '서로 다른 관할 구역의 은하 배수로가 한 지점에 무단 합류한 사실이 적발됨.',
    blurbKo: '수십만 은하의 흐름이 모이는 거대 갈림길. 하와이어로 "헤아릴 수 없는 하늘"이지만 면적은 이미 측량했다.',
    structure: {
      kind: 'filament', shapeSize: 59, shape: 'laniakea', strands: 3, strandRadiusVoxels: 2.3, junctionRadiusVoxels: 4.3,
      coreLayers: region('교차점', 'exotic_negative_matter', 'carbon_diamond_core'), sheathLayers: region('가닥 외피', 'cosmic_web_strand', 'axion_mist'),
      dustMaterial: 'axion_mist', dustCoverage: 0.22,
    },
  },
  {
    id: 'great_attractor', tier: 8, unlockLicenseLevel: 15, archetype: 'filament',
    nameKo: '거대 인력체', nameEn: 'Great Attractor', spectralCode: 'GA',
    realMassKg: 9e+46, realRadiusKm: 1e+21, gridSize: 139, latticeScale: 2.35,
    initialTempK: 40, ambientTempK: 40, reheatRate: 0.008,
    baseRewardCredits: 405000000000, licenseXp: 6710,
    resourceScale: 0.873982826058,
    hpScale: 3.10335169742e+16, valueScale: 79326.85951395, siteCostMult: 36000000, targetClearSec: 220,
    alienChance: 0.36, allowedAlienTraits: ['void_leech', 'chrono_turtle', 'quantum_slime'], alienCount: [1, 3],
    hasCitiesChance: 0, hasRingsChance: 0,
    compositionSummaryKo: '방사형 우주 그물 가닥이 굵은 음질량 교차 매듭으로 모이고, 액시온 안개가 주변 은하를 끌어당긴다.', demolitionOrderReasonKo: '지정 궤도에 주차된 은하들을 무단 견인해 민원이 폭주한 주범으로 지목됨.',
    blurbKo: '먼 은하의 진로까지 슬그머니 꺾어 놓는 중력 매듭. 과태료 고지서마저 끌려 들어가 회수가 안 된다.',
    structure: {
      kind: 'filament', shapeSize: 59, shape: 'attractor', strands: 4, strandRadiusVoxels: 2.6, junctionRadiusVoxels: 5.2,
      coreLayers: region('교차점', 'exotic_negative_matter', 'carbon_diamond_core'), sheathLayers: region('가닥 외피', 'cosmic_web_strand', 'axion_mist'),
      dustMaterial: 'axion_mist', dustCoverage: 0.3,
    },
  },
  {
    id: 'bootes_void_shell', tier: 8, unlockLicenseLevel: 16, archetype: 'shell_anomaly',
    nameKo: '목동자리 공동 외피', nameEn: 'Boötes Void Shell', spectralCode: 'BVS',
    realMassKg: 1e+46, realRadiusKm: 1.5e+21, gridSize: 133, latticeScale: 2.25,
    initialTempK: 16, ambientTempK: 16, reheatRate: 0.008,
    baseRewardCredits: 405000000000, licenseXp: 6710,
    resourceScale: 0.902046308756,
    hpScale: 3.89912571854e+16, valueScale: 88441.57897695, siteCostMult: 36000000, targetClearSec: 220,
    alienChance: 0.36, allowedAlienTraits: ['void_leech', 'frost_mite', 'quantum_slime'], alienCount: [1, 3],
    hasCitiesChance: 0, hasRingsChance: 0,
    compositionSummaryKo: '텅 빈 초거대 공동을 우주 그물 가닥과 액시온 안개 경계면이 둘러싸고, 중심에 음질량 봉인이 떠 있다.', demolitionOrderReasonKo: '공동의 공실 면적 신고서에서 외벽 두께가 고의로 누락된 사실이 확인됨.',
    blurbKo: '속이 너무 비어 현수막을 걸 못자리조차 없는 현장. 그래도 껍데기만은 묵직하게 정산된다.',
    structure: {
      kind: 'shell_anomaly', shapeSize: 59, shape: 'void_shell', style: 'vacuum_bubble', outerRadiusFrac: 0.74, shellThicknessVoxels: 1.7, coreRadiusFrac: 0.14,
      shellLayers: region('경계면', 'cosmic_web_strand', 'axion_mist'), coreLayers: region('중심 봉인', 'exotic_negative_matter'),
    },
  },
  {
    id: 'wormhole_throat', tier: 9, unlockLicenseLevel: 17, archetype: 'shell_anomaly',
    nameKo: '웜홀 목', nameEn: 'Wormhole Throat', spectralCode: 'WH',
    realMassKg: 1e+44, realRadiusKm: 5000000000000000000, gridSize: 117, latticeScale: 1.9,
    initialTempK: 18, ambientTempK: 18, reheatRate: 0.008,
    baseRewardCredits: 3037500000000, licenseXp: 10400,
    resourceScale: 1.32102610567,
    hpScale: 2.44791849411e+17, valueScale: 197555.5789695, siteCostMult: 270000000, targetClearSec: 210,
    alienChance: 0.36, allowedAlienTraits: ['chrono_turtle', 'quantum_slime', 'bureaucrat_crab'], alienCount: [1, 3],
    hasCitiesChance: 0, hasRingsChance: 0,
    compositionSummaryKo: '위상 결함과 배경복사 화석각으로 엮인 양쪽 통로 입구 안쪽에 힉스 응축액 고리가 겹겹이 둘러쳐져 있다.', demolitionOrderReasonKo: '초공간 본선 요금소를 무단 우회하는 미인가 지름길로 판정되어 폐쇄 명령이 내려짐.',
    blurbKo: '입구 너머 출구가 눈앞에 비치는 단축 통로. 통행료 미납 구간은 원칙대로 메워 버린다.',
    structure: {
      kind: 'shell_anomaly', shapeSize: 61, shape: 'wormhole', style: 'wormhole', outerRadiusFrac: 0.73, shellThicknessVoxels: 2.1, coreRadiusFrac: 0.19,
      shellLayers: region('경계면', 'topological_defect', 'cmb_fossil_crust'), coreLayers: region('중심 봉인', 'higgs_condensate'),
      throatMaterial: 'higgs_condensate', portalRingCount: 3,
    },
  },
  {
    id: 'false_vacuum_bubble', tier: 9, unlockLicenseLevel: 17, archetype: 'shell_anomaly',
    nameKo: '거짓 진공 거품', nameEn: 'False Vacuum Bubble', spectralCode: 'FV',
    realMassKg: 1e+48, realRadiusKm: 1e+22, gridSize: 119, latticeScale: 1.95,
    initialTempK: 20, ambientTempK: 20, reheatRate: 0.008,
    baseRewardCredits: 3037500000000, licenseXp: 10400,
    resourceScale: 1.27659108736,
    hpScale: 2.10098746411e+17, valueScale: 173963.8548796, siteCostMult: 270000000, targetClearSec: 210,
    alienChance: 0.36, allowedAlienTraits: ['quantum_slime', 'boomer', 'chrono_turtle'], alienCount: [1, 3],
    hasCitiesChance: 0, hasRingsChance: 0,
    compositionSummaryKo: '구형 배경복사 화석각과 위상 결함 경계가 초기 우주의 흔적을 감싸고, 중심에 힉스 응축액이 고여 있다.', demolitionOrderReasonKo: '거품의 광속 팽창 예정선이 인접 우주의 재개발 제한 구역과 정면으로 겹침.',
    blurbKo: '검수하는 동안에도 필지 면적이 바뀔 수 있는 불안정한 거품. 터지기 전에 견적서부터 찍는 게 상책이다.',
    structure: {
      kind: 'shell_anomaly', shapeSize: 61, shape: 'false_vacuum', style: 'vacuum_bubble', outerRadiusFrac: 0.79, shellThicknessVoxels: 1.8, coreRadiusFrac: 0.24,
      shellLayers: region('경계면', 'cmb_fossil_crust', 'topological_defect'), coreLayers: region('중심 봉인', 'higgs_condensate'),
    },
  },
  {
    id: 'cosmic_string_knot', tier: 9, unlockLicenseLevel: 18, archetype: 'shell_anomaly',
    nameKo: '우주끈 매듭', nameEn: 'Cosmic String Knot', spectralCode: 'CSK',
    realMassKg: 8e+45, realRadiusKm: 60000000000000000000, gridSize: 165, latticeScale: 2.7,
    initialTempK: 9, ambientTempK: 9, reheatRate: 0.008,
    baseRewardCredits: 3037500000000, licenseXp: 10400,
    resourceScale: 1.30867475737,
    hpScale: 1.99512524399e+17, valueScale: 165923.2708227, siteCostMult: 270000000, targetClearSec: 210,
    alienChance: 0.36, allowedAlienTraits: ['chrono_turtle', 'quantum_slime', 'void_leech'], alienCount: [1, 3],
    hasCitiesChance: 0, hasRingsChance: 0,
    compositionSummaryKo: '세 번 꼬인 위상 결함과 힉스 응축액 매듭 속에 배경복사 화석각이 끼어 있다.', demolitionOrderReasonKo: '우주 탄생 직후 방치된 무단 가설 전선으로 신고되어 원상 복구 명령이 발부됨.',
    blurbKo: '끈을 잘라 내도 매듭의 위상 이력이 남는다. 시공 책임을 물을 초기 우주 업체는 이미 해산했다.',
    structure: {
      kind: 'shell_anomaly', shapeSize: 61, shape: 'string_knot', style: 'string_knot', outerRadiusFrac: 0.79, shellThicknessVoxels: 2.3, coreRadiusFrac: 0.17,
      shellLayers: region('경계면', 'topological_defect', 'higgs_condensate'), coreLayers: region('중심 봉인', 'topological_defect'),
      throatMaterial: 'cmb_fossil_crust', portalRingCount: 2,
    },
  },
  {
    id: 'baby_universe', tier: 10, unlockLicenseLevel: 19, archetype: 'shell_anomaly',
    nameKo: '아기 우주', nameEn: 'Baby Universe', spectralCode: 'BB',
    realMassKg: 1e+50, realRadiusKm: 1e+23, gridSize: 111, latticeScale: 1.8,
    initialTempK: 8, ambientTempK: 8, reheatRate: 0.008,
    baseRewardCredits: 2.43e+13, licenseXp: 15600,
    resourceScale: 2.0047935068,
    hpScale: 8.96524622302e+18, valueScale: 881825.836725, siteCostMult: 2200000000, targetClearSec: 200,
    alienChance: 0.36, allowedAlienTraits: ['chrono_turtle', 'breeder', 'quantum_slime'], alienCount: [1, 3],
    hasCitiesChance: 0, hasRingsChance: 0,
    compositionSummaryKo: '얇은 시간자 격자 막과 배경복사 화석각이 아직 식지 않은 원시 특이점을 조심스럽게 감싸고 있다. 극저온 동결 후 해체해야 안전하다.', demolitionOrderReasonKo: '분기 우주의 출생 신고 기한이 모우주 표준시 기준으로 경과해 미등록 우주 정리 대상에 오름.',
    blurbKo: '시간이 막 흐르기 시작한 신생 현장. 빅뱅 축하 화환 대신 철거 공고문이 먼저 도착했다.',
    structure: {
      kind: 'shell_anomaly', shapeSize: 61, shape: 'baby_universe', style: 'vacuum_bubble', outerRadiusFrac: 0.78, shellThicknessVoxels: 2, coreRadiusFrac: 0.25,
      shellLayers: region('경계면', 'chronon_lattice', 'cmb_fossil_crust'), coreLayers: region('중심 봉인', 'primordial_singularity'),
    },
  },
  {
    id: 'brane_collision', tier: 10, unlockLicenseLevel: 19, archetype: 'shell_anomaly',
    nameKo: '막우주 충돌면', nameEn: 'Brane Collision', spectralCode: 'BR',
    realMassKg: 2e+52, realRadiusKm: 3e+23, gridSize: 129, latticeScale: 2.09,
    initialTempK: 14, ambientTempK: 14, reheatRate: 0.008,
    baseRewardCredits: 2.43e+13, licenseXp: 15600,
    resourceScale: 1.85156463585,
    hpScale: 7.12708845964e+18, valueScale: 665721.058842, siteCostMult: 2200000000, targetClearSec: 200,
    alienChance: 0.36, allowedAlienTraits: ['quantum_slime', 'chrono_turtle', 'void_leech'], alienCount: [1, 3],
    hasCitiesChance: 0, hasRingsChance: 0,
    compositionSummaryKo: '평행한 두 시간자 격자 막 사이의 틈으로 힉스 응축액과 원시 특이점 파편이 배어 나온다.', demolitionOrderReasonKo: '평행 우주 간 법정 이격 거리 기준 위반에 따른 강제 분리 공사.',
    blurbKo: '서로 다른 우주의 단면 두 장이 맞닿아 스파크를 튄다. 양쪽 본사 모두 상대방 과실이라 주장 중이다.',
    structure: {
      kind: 'shell_anomaly', shapeSize: 61, shape: 'brane_collision', style: 'brane_pair', outerRadiusFrac: 0.81, shellThicknessVoxels: 2.6, coreRadiusFrac: 0.2,
      shellLayers: region('경계면', 'chronon_lattice', 'topological_defect'), coreLayers: region('중심 봉인', 'primordial_singularity'),
      throatMaterial: 'higgs_condensate', portalRingCount: 2,
    },
  },
  {
    id: 'bureaucratic_archive_universe', tier: 10, unlockLicenseLevel: 20, archetype: 'shell_anomaly',
    nameKo: '결재 기록 우주', nameEn: 'Bureaucratic Archive Universe', spectralCode: 'ARC',
    realMassKg: 7e+53, realRadiusKm: 4e+23, gridSize: 153, latticeScale: 2.5,
    initialTempK: 4, ambientTempK: 4, reheatRate: 0.008,
    baseRewardCredits: 2.43e+13, licenseXp: 15600,
    resourceScale: 1.90978305362,
    hpScale: 3.37327857378e+18, valueScale: 499646.882556, siteCostMult: 2200000000, targetClearSec: 200,
    alienChance: 0.7, allowedAlienTraits: ['bureaucrat_crab', 'chrono_turtle', 'intelligent'], alienCount: [1, 3],
    hasCitiesChance: 0, hasRingsChance: 0,
    compositionSummaryKo: '결재 서류층과 시간자 격자로 쌓은 입방 서고 한가운데에 원시 특이점과 최초 결재 원본이 봉인되어 있다.', demolitionOrderReasonKo: '철거 완료 확인서의 법정 보존 기간이 만료되어, 확인서를 보관하던 우주 자체를 일괄 폐기함.',
    blurbKo: '우주 철거 대장의 마지막 권이자 현장 그 자체. 이것마저 치우고 나면 서류철도, 서류철을 넣을 우주도 남지 않는다.',
    structure: {
      kind: 'shell_anomaly', shapeSize: 61, shape: 'archive', style: 'archive_cube', outerRadiusFrac: 0.56, shellThicknessVoxels: 1.8, coreRadiusFrac: 0.24,
      shellLayers: region('경계면', 'bureaucratic_paperwork', 'chronon_lattice'), coreLayers: region('중심 봉인', 'primordial_singularity'),
    },
  },
] as const;

export type CelestialBodyId = (typeof CELESTIAL_BODIES)[number]['id'];

export const CELESTIAL_BODY_BY_ID: Readonly<Record<string, CelestialBodyTemplate>> = Object.fromEntries(
  CELESTIAL_BODIES.map((b) => [b.id, b]),
);

export function getBodiesForTier(tier: CosmicTier): CelestialBodyTemplate[] {
  return CELESTIAL_BODIES.filter((b) => b.tier === tier);
}

/** 현재 면허 등급으로 수주 가능한 템플릿 */
export function getAvailableBodies(licenseLevel: number): CelestialBodyTemplate[] {
  return CELESTIAL_BODIES.filter(b => b.unlockLicenseLevel <= licenseLevel && (b.tier >= 6) === (licenseLevel >= 11));
}

/** 면허 등급으로 열려 있는 최고 우주 등급 */
export function getMaxTierForLicense(licenseLevel: number): CosmicTier {
  let max: CosmicTier = 1;
  for (const t of COSMIC_TIERS) {
    if (t.unlockLicenseLevel <= licenseLevel) max = t.tier;
  }
  return max;
}

// ─────────────────────────────────────────────────────────────────────────────
// 절차적 한국어 천체 목록명 생성기
// ─────────────────────────────────────────────────────────────────────────────

const CONSTELLATIONS_KO = [
  '수건자리',
  '찻주전자자리',
  '졸린고래자리',
  '서류철자리',
  '우회전자리',
  '민원인자리',
  '도장자리',
  '빨간펜자리',
  '점심시간자리',
  '결재판자리',
  '분실물자리',
  '대기번호자리',
  '고무인자리',
  '야근자리',
  '화분자리',
  '돌고래작별자리',
] as const;

const GREEK_KO = ['알파', '베타', '감마', '델타', '엡실론', '제타', '에타', '세타', '요타', '카파', '람다', '뮤'] as const;

const ASTEROID_NICKNAMES_KO = [
  '뒤뚱이',
  '감자칩',
  '굴러온돌',
  '미납고지서',
  '먼지뭉치',
  '찌그러진냄비',
  '잃어버린양말',
  '삼각김밥',
  '공사장자갈',
  '덜익은호두',
  '누가버린벽돌',
  '모서리',
  '반품불가',
  '임시야적',
] as const;

const COMET_SURNAMES_KO = ['뱁새', '주무관', '감리단', '야근조', '하청', '측량반', '민원실', '경리과'] as const;

const GALAXY_NICKNAMES_KO = [
  '엎질러진 우유',
  '졸음운전',
  '식은 커피',
  '빈 결재란',
  '도넛 한 상자',
  '풀린 실타래',
  '주말 출근',
  '남의 일',
  '접시 안테나',
  '거의 무해함',
] as const;

const ROMAN = ['Ⅰ', 'Ⅱ', 'Ⅲ', 'Ⅳ', 'Ⅴ', 'Ⅵ', 'Ⅶ', 'Ⅷ'] as const;
const PLANET_LETTERS = ['b', 'c', 'd', 'e', 'f', 'g', 'h'] as const;

function pick<T>(arr: readonly T[], rng: () => number): T {
  return arr[Math.min(arr.length - 1, Math.floor(rng() * arr.length))] as T;
}

function randInt(min: number, max: number, rng: () => number): number {
  return min + Math.floor(rng() * (max - min + 1));
}

/**
 * 철거 대상의 목록명을 만든다. 같은 rng 시퀀스를 넣으면 같은 이름이 나온다.
 *
 * 예) 소행성  → "(4179) 감자칩"
 *     혜성    → "42P/뱁새-주무관"
 *     행성    → "서류철자리 감마 b"
 *     거대행성 → "수건자리 델타 Ⅳ"
 *     항성    → "HD 204961 (야근자리 알파)"
 *     항성계  → "도장자리 베타 항성계"
 *     은하    → "NGC 4242 ‘식은 커피’ 은하"
 */
export function generateTargetName(template: CelestialBodyTemplate, rng: () => number = Math.random): string {
  switch (template.archetype) {
    case 'asteroid':
      return `(${randInt(1000, 99999, rng)}) ${pick(ASTEROID_NICKNAMES_KO, rng)}`;
    case 'comet': {
      const i = Math.min(COMET_SURNAMES_KO.length - 1, Math.floor(rng() * COMET_SURNAMES_KO.length));
      let j = Math.min(COMET_SURNAMES_KO.length - 1, Math.floor(rng() * COMET_SURNAMES_KO.length));
      if (j === i) j = (i + 1) % COMET_SURNAMES_KO.length;
      const a = COMET_SURNAMES_KO[i] as string;
      const b = COMET_SURNAMES_KO[j] as string;
      return `${randInt(2, 420, rng)}P/${a}-${b}`;
    }
    case 'desert_planet':
    case 'ocean_world':
    case 'lava_planet':
      return `${pick(CONSTELLATIONS_KO, rng)} ${pick(GREEK_KO, rng)} ${pick(PLANET_LETTERS, rng)}`;
    case 'methane_moon':
      return `${pick(CONSTELLATIONS_KO, rng)} ${pick(GREEK_KO, rng)} ${pick(PLANET_LETTERS, rng)}-${pick(ROMAN, rng)}`;
    case 'ice_giant':
    case 'gas_giant':
      return `${pick(CONSTELLATIONS_KO, rng)} ${pick(GREEK_KO, rng)} ${pick(ROMAN, rng)}`;
    case 'star':
      return `HD ${randInt(100000, 359999, rng)} (${pick(CONSTELLATIONS_KO, rng)} ${pick(GREEK_KO, rng)})`;
    case 'star_system':
      return `${pick(CONSTELLATIONS_KO, rng)} ${pick(GREEK_KO, rng)} 항성계`;
    case 'cluster':
    case 'filament':
    case 'shell_anomaly':
      return `${template.spectralCode}-${randInt(100, 999, rng)} ${pick(CONSTELLATIONS_KO, rng)} ${template.nameKo}`;
    case 'galaxy_spiral':
    case 'galaxy_ring':
    case 'galaxy_elliptical': {
      const catalog = pick(['NGC', 'IC', 'UGC', 'M'] as const, rng);
      const num = catalog === 'M' ? randInt(111, 420, rng) : randInt(1000, 7840, rng);
      return `${catalog} ${num} ‘${pick(GALAXY_NICKNAMES_KO, rng)}’ 은하`;
    }
  }
}

/** 철거 공고 번호. 예) "은건교 고시 제2042-0417호" */
export function generateNoticeNumber(rng: () => number = Math.random): string {
  return `은건교 고시 제${randInt(2040, 2099, rng)}-${String(randInt(1, 9999, rng)).padStart(4, '0')}호`;
}
