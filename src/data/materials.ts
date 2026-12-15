/**
 * materials.ts — 복셀 재질 대장 (은하 건설교통부 고시 제42-가호 별표 1)
 *
 * 규칙 요약 (자세한 것은 docs/ARCHITECTURE.md §5 참고)
 * - `state === 'solid'` 재질은 언제나 채굴 가능하며 `freezingPointK` 는 null 이다.
 * - 유체(liquid / gas / plasma) 재질은 복셀의 유효 온도가 `freezingPointK` 이하가 되면
 *   `frozenNameKo` / `frozenColorHex` / `frozenDurability` 를 가진 고체로 "동결"된다.
 *   동결 전에는 피해가 15%만 들어가고(balance.ts 의 UNFROZEN_DAMAGE_MULT) 보상이 0 이다.
 * - `requiresFreeze === true` 인 재질(암흑 물질, 사건의 지평선)은 동결 전에는 완전 무적이다.
 * - 복셀 한 칸의 실제 체력 = durability(또는 frozenDurability) × 천체 템플릿의 hpScale.
 * - 복셀 한 칸의 실제 매각가 = basePrice × 천체 템플릿의 valueScale × 광석 순도 배율.
 *
 * 물성치(밀도·어는점)는 실제 값을 기준으로 하되, 게임 진행에 필요한 곳은
 * "행정 편의상" 손을 댔다. 손댄 곳은 triviaKo 에 자백해 두었다.
 */

export type MaterialState = 'solid' | 'liquid' | 'gas' | 'plasma';

export type MaterialCategory =
  | 'silicate'
  | 'carbon'
  | 'metal'
  | 'ice'
  | 'volatile'
  | 'plasma'
  | 'exotic'
  | 'civilization';

export const MATERIAL_IDS = [
  // solid
  'regolith',
  'carbonaceous_chondrite',
  'olivine',
  'basalt',
  'quartz',
  'iron_oxide_sand',
  'bridgmanite',
  'iron_nickel',
  'platinum_group',
  'dense_iron_core',
  'sulfur',
  'tholin',
  'biosphere',
  'silicon_carbide',
  'diamond',
  'city_block',
  'tech_core',
  'neutronium',
  'coprolite_slag',
  'obsidian_glass',
  'ice_crystal',
  'bismuth_crystal',
  'pyrite_vein',
  'neutron_crust',
  'ancient_monolith',
  // liquid
  'magma',
  'water',
  'ammonia',
  'methane',
  'metallic_hydrogen',
  'liquid_sulfur',
  'superfluid_helium',
  // gas
  'carbon_dioxide',
  'air',
  'hydrogen_helium',
  'nebula_gas',
  'dark_matter',
  // plasma
  'stellar_plasma',
  'fusion_core_plasma',
  'star_cluster',
  'event_horizon',
  'icm_plasma',
  'carbon_diamond_core',
  'dyson_panel',
  'cosmic_web_strand',
  'axion_mist',
  'exotic_negative_matter',
  'higgs_condensate',
  'topological_defect',
  'cmb_fossil_crust',
  'chronon_lattice',
  'bureaucratic_paperwork',
  'primordial_singularity',
] as const;

export type MaterialId = (typeof MATERIAL_IDS)[number];

export interface MaterialDef {
  id: MaterialId;
  nameKo: string;
  nameEn: string;
  /** 화학식 또는 조성 표기 (UI 툴팁에 그대로 노출) */
  formula: string;
  state: MaterialState;
  /** 고체는 null. 유체는 이 온도(K) 이하에서 동결된다. */
  freezingPointK: number | null;
  /**
   * 액화점 / 끓는점 (K).
   * - null 또는 생략 시 3상 전환 없음 (직접 승화, 초임계 액체, 플라스마, requiresFreeze 이종 물질).
   * - 숫자 지정 시 반드시 `boilingPointK > freezingPointK * THAW_HYSTERESIS` 여야 한다.
   */
  boilingPointK?: number | null;
  /** state === 'gas' 인 3상 재질이 액화(fp < T <= bp)되었을 때 표시 이름·색상·불투명도 */
  liquidNameKo?: string | null;
  liquidColorHex?: string | null;
  liquidOpacity?: number | null;
  /** state === 'liquid' 인 3상 재질이 기화(T > bp)되었을 때 표시 이름·색상·불투명도 */
  gasNameKo?: string | null;
  gasColorHex?: string | null;
  gasOpacity?: number | null;
  /** 동결 시 표시 이름. 고체는 null. */
  frozenNameKo: string | null;
  /** 동결 시 색. 고체는 null. */
  frozenColorHex: string | null;
  /** 동결 시 내구도. 고체는 null. */
  frozenDurability: number | null;
  /** 기본 내구도. 유체의 경우 동결 전 내구도. */
  durability: number;
  /** 밀도 g/cm³ (대표값) */
  densityGcm3: number;
  /** 복셀 1칸 기준 매각가 (크레딧, valueScale 적용 전) */
  basePrice: number;
  colorHex: string;
  /** 자체 발광색. 없으면 발광하지 않는다. */
  emissiveHex?: string;
  /** 발광 세기 (0~2). emissiveHex 가 있을 때만 의미가 있다. 기본 1. */
  emissiveIntensity?: number;
  /** 1.0 = 불투명. 유체는 0.45 ~ 0.85 */
  opacity: number;
  category: MaterialCategory;
  /** true 면 동결되기 전에는 어떤 도구로도 피해를 줄 수 없다. */
  requiresFreeze?: boolean;
  /** true 면 파괴 시 크레딧과 자원을 전혀 주지 않는다 (슬래그·배설물 등). */
  noYield?: boolean;
  triviaKo: string;
}

export const MATERIALS: readonly MaterialDef[] = [
  // ───────────────────────────── 고체 ─────────────────────────────
  {
    id: 'regolith',
    nameKo: '레골리스',
    nameEn: 'Regolith',
    formula: 'SiO₂·FeO·Al₂O₃ (dust)',
    state: 'solid',
    freezingPointK: null,
    frozenNameKo: null,
    frozenColorHex: null,
    frozenDurability: null,
    durability: 1,
    densityGcm3: 1.5,
    basePrice: 1,
    colorHex: '#b9b3a8',
    opacity: 1,
    category: 'silicate',
    triviaKo:
      '수십억 년간 미소 운석이 표면을 빻아 만든 가루. 달의 레골리스는 유리 조각처럼 날카로워 아폴로 우주복 관절을 갉아먹었고, 화약 냄새가 난다는 증언이 남아 있다. 철거 견적서에는 "먼지(기타)"로 분류되며, 이의가 있으면 먼지에게 직접 제기하면 된다.',
  },
  {
    id: 'carbonaceous_chondrite',
    nameKo: '탄소질 콘드라이트',
    nameEn: 'Carbonaceous Chondrite',
    formula: 'C + (Mg,Fe)₃Si₂O₅(OH)₄',
    state: 'solid',
    freezingPointK: null,
    frozenNameKo: null,
    frozenColorHex: null,
    frozenDurability: null,
    durability: 2,
    densityGcm3: 2.2,
    basePrice: 2,
    colorHex: '#5b5566',
    opacity: 1,
    category: 'carbon',
    triviaKo:
      '태양계에서 가장 오래된 고체 중 하나로 나이가 약 45억 6,800만 년이다. 머치슨 운석에서는 아미노산이 70종 넘게 검출되었고, 반사율이 3~9%라 갓 깐 아스팔트보다 검다. 생명의 재료를 실은 타임캡슐이지만 공사 일정표에는 "검은 돌 (연식 오래됨)"이라고만 적혀 있다.',
  },
  {
    id: 'olivine',
    nameKo: '감람석',
    nameEn: 'Olivine',
    formula: 'Mg₂SiO₄',
    state: 'solid',
    freezingPointK: null,
    frozenNameKo: null,
    frozenColorHex: null,
    frozenDurability: null,
    durability: 3,
    densityGcm3: 3.3,
    basePrice: 3,
    colorHex: '#9ccf6a',
    opacity: 1,
    category: 'silicate',
    triviaKo:
      '지구 상부 맨틀의 절반 이상을 차지하는 연두색 광물. 보석 등급은 페리도트라 불리며, 팔라사이트 운석에서는 철-니켈 속에 박힌 채 발견된다. 하와이 파파콜레아 해변은 이것으로 된 초록 모래밭이다. 본 공사는 해변을 선호하지 않는다. 치우기 번거롭기 때문이다.',
  },
  {
    id: 'basalt',
    nameKo: '현무암',
    nameEn: 'Basalt',
    formula: 'CaAl₂Si₂O₈ + (Mg,Fe)SiO₃',
    state: 'solid',
    freezingPointK: null,
    frozenNameKo: null,
    frozenColorHex: null,
    frozenDurability: null,
    durability: 4,
    densityGcm3: 3.0,
    basePrice: 4,
    colorHex: '#6f7f96',
    opacity: 1,
    category: 'silicate',
    triviaKo:
      '사장석과 휘석으로 이루어진 화산암. 지구 해양 지각 전체, 달의 바다, 금성 표면의 대부분, 소행성 베스타의 껍질이 전부 이것이다. 암석형 천체의 기본 바닥재인 셈이라 은하 표준 철거 단가표의 기준 재질(단가 지수 1.00)로 쓰인다.',
  },
  {
    id: 'quartz',
    nameKo: '석영 모래',
    nameEn: 'Quartz Sand',
    formula: 'SiO₂',
    state: 'solid',
    freezingPointK: null,
    frozenNameKo: null,
    frozenColorHex: null,
    frozenDurability: null,
    durability: 2,
    densityGcm3: 2.65,
    basePrice: 2,
    colorHex: '#f0dcae',
    opacity: 1,
    category: 'silicate',
    triviaKo:
      '모스 경도 7, 압전 효과가 있어 눌리면 전기를 낸다. 지구 대륙 지각에서 장석 다음으로 흔한 광물이며 모래 언덕의 주성분이다. 사막 행성 주민들은 이걸로 시계와 유리와 반도체를 만들었고, 그 반도체로 철거 유예 신청서를 작성했다. 신청서는 반려되었다.',
  },
  {
    id: 'iron_oxide_sand',
    nameKo: '산화철 모래',
    nameEn: 'Hematite Sand',
    formula: 'Fe₂O₃',
    state: 'solid',
    freezingPointK: null,
    frozenNameKo: null,
    frozenColorHex: null,
    frozenDurability: null,
    durability: 2,
    densityGcm3: 5.2,
    basePrice: 3,
    colorHex: '#e08a5b',
    opacity: 1,
    category: 'silicate',
    triviaKo:
      '화성이 붉은 이유. 정확히는 수십 나노미터 크기의 적철석 먼지가 표면을 얇게 덮고 있는 것으로, 그 아래 암석은 대부분 회색이다. 행성 전체가 녹슬었다는 뜻이므로 감가상각이 이미 끝난 자산으로 회계 처리한다.',
  },
  {
    id: 'bridgmanite',
    nameKo: '브리지마나이트',
    nameEn: 'Bridgmanite',
    formula: 'MgSiO₃ (perovskite)',
    state: 'solid',
    freezingPointK: null,
    frozenNameKo: null,
    frozenColorHex: null,
    frozenDurability: null,
    durability: 10,
    densityGcm3: 4.1,
    basePrice: 9,
    colorHex: '#c98b6b',
    opacity: 1,
    category: 'silicate',
    triviaKo:
      '지구 부피의 약 38%를 차지하는, 지구에서 가장 흔한 광물. 그런데도 24만 기압 이상에서만 안정해서 2014년에야 운석 속 충격 맥에서 자연 시료가 확인되어 이름을 얻었다. 가장 흔한 것이 가장 늦게 발견된 사례로, 본사 인사팀의 존재와 같은 범주에 속한다.',
  },
  {
    id: 'iron_nickel',
    nameKo: '철-니켈 합금',
    nameEn: 'Iron-Nickel Alloy',
    formula: 'Fe-Ni',
    state: 'solid',
    freezingPointK: null,
    frozenNameKo: null,
    frozenColorHex: null,
    frozenDurability: null,
    durability: 8,
    densityGcm3: 7.9,
    basePrice: 10,
    colorHex: '#aebccb',
    opacity: 1,
    category: 'metal',
    triviaKo:
      '카마사이트와 태나이트가 교대로 자란 금속. 단면을 산으로 부식시키면 비트만슈테텐 무늬가 드러나는데, 100만 년에 수 도씩 식어야만 생기므로 위조가 불가능하다. 즉 이 금속은 부서진 원시 행성의 핵에서 왔다. 누군가 이미 한 번 철거한 현장이라는 뜻이다.',
  },
  {
    id: 'platinum_group',
    nameKo: '백금족 광맥',
    nameEn: 'Platinum-Group Metals',
    formula: 'Pt-Ir-Os-Pd',
    state: 'solid',
    freezingPointK: null,
    frozenNameKo: null,
    frozenColorHex: null,
    frozenDurability: null,
    durability: 12,
    densityGcm3: 21.4,
    basePrice: 40,
    colorHex: '#f1e6c4',
    emissiveHex: '#6b5a2a',
    emissiveIntensity: 0.25,
    opacity: 1,
    category: 'metal',
    triviaKo:
      '오스뮴(22.59 g/cm³)과 이리듐은 자연에서 가장 밀도가 높은 원소다. 친철 원소라 행성이 분화될 때 전부 핵으로 가라앉기 때문에 지각에는 거의 없고, 분화되지 않은 소행성에는 남아 있다. 6,600만 년 전 지구의 이리듐 층은 그런 소행성 하나가 배달 사고를 낸 흔적이다.',
  },
  {
    id: 'dense_iron_core',
    nameKo: '초고압 철 핵',
    nameEn: 'Compressed Iron Core',
    formula: 'Fe (hcp ε-iron)',
    state: 'solid',
    freezingPointK: null,
    frozenNameKo: null,
    frozenColorHex: null,
    frozenDurability: null,
    durability: 28,
    densityGcm3: 12.9,
    basePrice: 30,
    colorHex: '#ffb86b',
    emissiveHex: '#c2551e',
    emissiveIntensity: 0.5,
    opacity: 1,
    category: 'metal',
    triviaKo:
      '지구 내핵은 약 5,400 K로 태양 표면만큼 뜨겁지만 330만 기압에 눌려 고체로 남아 있다. 해마다 약 1 mm씩 자라며 지진파가 남북 방향으로 더 빨리 지나가는 이방성을 보인다. 행성의 자기장을 만드는 심장부이므로 철거 시 주민 나침반 민원이 접수될 수 있다. 접수만 된다.',
  },
  {
    id: 'sulfur',
    nameKo: '황 퇴적층',
    nameEn: 'Sulfur Deposit',
    formula: 'S₈',
    state: 'solid',
    freezingPointK: null,
    frozenNameKo: null,
    frozenColorHex: null,
    frozenDurability: null,
    durability: 2,
    densityGcm3: 2.07,
    basePrice: 3,
    colorHex: '#f4d94e',
    opacity: 1,
    category: 'volatile',
    triviaKo:
      '목성의 위성 이오가 피자처럼 보이는 이유. 400개가 넘는 활화산이 황과 이산화황을 500 km 상공까지 뿜어 올린다. 황은 온도에 따라 노랑, 주황, 빨강, 검정으로 색이 바뀌어 지표 온도계 노릇을 한다. 현장 냄새에 관한 산재 신청은 받지 않는다.',
  },
  {
    id: 'tholin',
    nameKo: '톨린',
    nameEn: 'Tholin',
    formula: 'Tholin (CₓHᵧN_z)',
    state: 'solid',
    freezingPointK: null,
    frozenNameKo: null,
    frozenColorHex: null,
    frozenDurability: null,
    durability: 2,
    densityGcm3: 1.4,
    basePrice: 6,
    colorHex: '#d8894f',
    opacity: 1,
    category: 'carbon',
    triviaKo:
      '메탄과 질소가 자외선·우주선을 맞아 중합된 적갈색 유기 타르. 1979년 칼 세이건과 비슈운 카레가 그리스어 "진흙투성이"에서 이름을 지었다. 타이탄의 주황색 안개와 명왕성의 붉은 얼룩이 이것이다. 지구에는 자연 상태로 존재하지 않는데, 산소가 다 먹어 치우기 때문이다.',
  },
  {
    id: 'biosphere',
    nameKo: '생물권 표토',
    nameEn: 'Biosphere Topsoil',
    formula: 'C₆H₁₀O₅ + humus',
    state: 'solid',
    freezingPointK: null,
    frozenNameKo: null,
    frozenColorHex: null,
    frozenDurability: null,
    durability: 2,
    densityGcm3: 1.3,
    basePrice: 8,
    colorHex: '#6fd17e',
    opacity: 1,
    category: 'carbon',
    triviaKo:
      '지구 생물량은 탄소 기준 약 5,500억 톤이고 그중 80%가 식물이다. 표토 1 cm가 쌓이는 데 수백 년이 걸리며, 흙 한 숟갈에 지구 인구보다 많은 미생물이 산다. 환경영향평가서 서식에는 해당 항목을 적는 칸이 없어서 평가는 매번 "이상 없음"으로 끝난다.',
  },
  {
    id: 'silicon_carbide',
    nameKo: '탄화규소',
    nameEn: 'Silicon Carbide (Moissanite)',
    formula: 'SiC',
    state: 'solid',
    freezingPointK: null,
    frozenNameKo: null,
    frozenColorHex: null,
    frozenDurability: null,
    durability: 45,
    densityGcm3: 3.21,
    basePrice: 55,
    colorHex: '#6fd6c8',
    opacity: 1,
    category: 'carbon',
    triviaKo:
      '모스 경도 9.25. 1893년 앙리 무아상이 캐니언 디아블로 운석에서 발견했다. 운석 속 탄화규소 알갱이는 태양계보다 오래된 "선태양계 입자"로, 죽어 가는 탄소별의 바람 속에서 응결했다. 탄소가 산소보다 많은 탄소 행성에서는 이것이 그냥 흔한 돌이다.',
  },
  {
    id: 'diamond',
    nameKo: '다이아몬드 핵',
    nameEn: 'Diamond Core',
    formula: 'C (Diamond)',
    state: 'solid',
    freezingPointK: null,
    frozenNameKo: null,
    frozenColorHex: null,
    frozenDurability: null,
    durability: 110,
    densityGcm3: 3.51,
    basePrice: 160,
    colorHex: '#bfeaff',
    emissiveHex: '#4f9fd6',
    emissiveIntensity: 0.35,
    opacity: 1,
    category: 'carbon',
    triviaKo:
      '천왕성·해왕성 내부 약 8,000 km 깊이에서는 메탄이 쪼개지며 탄소가 다이아몬드로 압축되어 수천 년에 걸쳐 비처럼 가라앉는다. 2017년 SLAC 레이저 실험으로 재현되었다. 은하계에서 가장 흔한 보석이므로 본 공사는 이것을 "투명 골재"로 분류하고 감동하지 않는다.',
  },
  {
    id: 'city_block',
    nameKo: '문명 구조물',
    nameEn: 'Civilization Structure',
    formula: 'CaO·SiO₂ + Fe (rebar)',
    state: 'solid',
    freezingPointK: null,
    frozenNameKo: null,
    frozenColorHex: null,
    frozenDurability: null,
    durability: 6,
    densityGcm3: 2.4,
    basePrice: 26,
    colorHex: '#f2c4d6',
    emissiveHex: '#ffd98a',
    emissiveIntensity: 0.3,
    opacity: 1,
    category: 'civilization',
    triviaKo:
      '규산칼슘 수화물과 철근으로 지은 고층 주거·업무 시설. 수천 년에 걸친 건축 양식이 한 블록에 압축되어 있다. 철거 계획은 가장 가까운 항성계의 지하 민원실에 50 표준년 동안 공람되었으므로 주민들에게는 이의를 제기할 시간이 충분했다. 초광속 여행을 발명하지 못한 것은 주민 귀책 사유다.',
  },
  {
    id: 'tech_core',
    nameKo: '초합금 기술 코어',
    nameEn: 'Hyperalloy Tech Core',
    formula: 'Ti-Hf-C + ⁿX',
    state: 'solid',
    freezingPointK: null,
    frozenNameKo: null,
    frozenColorHex: null,
    frozenDurability: null,
    durability: 24,
    densityGcm3: 8.6,
    basePrice: 140,
    colorHex: '#8fe3ff',
    emissiveHex: '#38c8ff',
    emissiveIntensity: 0.9,
    opacity: 1,
    category: 'civilization',
    triviaKo:
      '탄화하프늄-탄화탄탈 계열은 녹는점이 4,200 K를 넘어 알려진 물질 중 가장 높다. 이 문명은 거기에 정체불명의 원소 ⁿX를 섞어 도시의 동력원을 만들었다. 재활용 센터 감정가가 높지만 설명서가 전부 멸종 예정 언어로 쓰여 있어 A/S는 불가능하다.',
  },
  {
    id: 'neutronium',
    nameKo: '뉴트로늄',
    nameEn: 'Neutronium',
    formula: 'n⁰ (degenerate)',
    state: 'solid',
    freezingPointK: null,
    frozenNameKo: null,
    frozenColorHex: null,
    frozenDurability: null,
    durability: 320,
    densityGcm3: 4.0e14,
    basePrice: 420,
    colorHex: '#e9e4ff',
    emissiveHex: '#9d8cff',
    emissiveIntensity: 0.8,
    opacity: 1,
    category: 'exotic',
    triviaKo:
      '중성자 축퇴압으로 버티는 물질. 밀도 약 4×10¹⁴ g/cm³로 찻숟갈 하나가 수억 톤이다. 내부 지각에는 핵자들이 뇨키·스파게티·라자냐 모양으로 뭉친 "핵 파스타" 층이 있으며 강철보다 100억 배 단단한 것으로 계산된다. 청색 초거성의 핵에 이것이 벌써 들어 있는 것은 천체물리학적으로 이르지만, 공정표가 그렇게 되어 있다.',
  },

  // ───────────────────────────── 액체 ─────────────────────────────
  {
    id: 'magma',
    nameKo: '규산염 마그마',
    nameEn: 'Silicate Magma',
    formula: 'SiO₂-MgO-FeO (melt)',
    state: 'liquid',
    boilingPointK: 2800,
    gasNameKo: '규산염 증기', gasColorHex: '#ffb97a', gasOpacity: 0.52,
    freezingPointK: 1150,
    frozenNameKo: '급랭 흑요석',
    frozenColorHex: '#4a4458',
    frozenDurability: 7,
    durability: 3,
    densityGcm3: 2.7,
    basePrice: 5,
    colorHex: '#ff8a3d',
    emissiveHex: '#ff5a1f',
    emissiveIntensity: 1.2,
    opacity: 0.85,
    category: 'silicate',
    triviaKo:
      '현무암질 마그마는 약 1,270~1,470 K에서 분출하고 유문암질은 970 K 근처에서도 흐른다. 규소 함량이 높을수록 끈적해져 점성이 물의 10만 배에서 1,000억 배까지 벌어진다. 본 공사는 1,150 K를 행정상 응고점으로 고시했으며 마그마 측의 이의 신청은 접수되지 않았다.',
  },
  {
    id: 'water',
    nameKo: '물',
    nameEn: 'Liquid Water',
    formula: 'H₂O',
    state: 'liquid',
    boilingPointK: 373.15,
    gasNameKo: '과열 수증기', gasColorHex: '#d4f0ff', gasOpacity: 0.45,
    freezingPointK: 273.15,
    frozenNameKo: '얼음 Ih',
    frozenColorHex: '#6ec9ee',
    frozenDurability: 3,
    durability: 1,
    densityGcm3: 1.0,
    basePrice: 3,
    colorHex: '#4fb6e8',
    opacity: 0.72,
    category: 'ice',
    triviaKo:
      '얼면 부피가 9% 늘어나 자기 위에 뜨는 희귀한 액체. 덕분에 바다는 위에서부터 얼고 그 밑의 생물이 살아남는다. 결정 구조가 알려진 얼음만 스무 가지에 가깝고, 우주에서 가장 흔한 형태는 혜성과 성간 먼지를 덮은 비정질 얼음이다. 해양 행성 철거 시 수건 지참을 권장한다.',
  },
  {
    id: 'ammonia',
    nameKo: '암모니아',
    nameEn: 'Liquid Ammonia',
    formula: 'NH₃',
    state: 'liquid',
    boilingPointK: 239.8,
    gasNameKo: '암모니아 증기', gasColorHex: '#dfd0fa', gasOpacity: 0.48,
    freezingPointK: 195.4,
    frozenNameKo: '암모니아 얼음',
    frozenColorHex: '#c4b5f5',
    frozenDurability: 3,
    durability: 1,
    densityGcm3: 0.68,
    basePrice: 5,
    colorHex: '#c9a8f0',
    opacity: 0.7,
    category: 'ice',
    triviaKo:
      '195.4 K에서 얼고 239.8 K에서 끓는다. 물에 섞이면 어는점을 176 K까지 끌어내리는 천연 부동액이라 타이탄과 엔셀라두스의 지하 바다를 액체로 유지해 준다. 목성의 흰 구름띠는 암모니아 얼음 결정이다. 냄새에 관해서는 황 퇴적층 항목의 산재 규정을 준용한다.',
  },
  {
    id: 'methane',
    nameKo: '액체 메탄',
    nameEn: 'Liquid Methane',
    formula: 'CH₄',
    state: 'liquid',
    boilingPointK: 111.7,
    gasNameKo: '메탄 가스', gasColorHex: '#7ee8d8', gasOpacity: 0.48,
    freezingPointK: 90.7,
    frozenNameKo: '메탄 얼음',
    frozenColorHex: '#c4b5f5',
    frozenDurability: 3,
    durability: 1,
    densityGcm3: 0.42,
    basePrice: 6,
    colorHex: '#3fc6b4',
    opacity: 0.68,
    category: 'volatile',
    triviaKo:
      '90.7 K에서 얼고 111.7 K에서 끓는다. 타이탄 표면(94 K)은 이 좁은 21도 구간 안에 있어서 메탄이 비로 내리고 강으로 흐르고 바다로 고인다. 가장 큰 바다 크라켄 마레는 카스피해보다 넓다. 3.3 K만 더 식히면 전부 언다는 뜻이므로 견적이 저렴하다.',
  },
  {
    id: 'metallic_hydrogen',
    nameKo: '액체 금속 수소',
    nameEn: 'Liquid Metallic Hydrogen',
    formula: 'H (metallic)',
    state: 'liquid',
    boilingPointK: null,
    freezingPointK: 45,
    frozenNameKo: '금속 수소 결정',
    frozenColorHex: '#e6eefc',
    frozenDurability: 60,
    durability: 6,
    densityGcm3: 1.3,
    basePrice: 70,
    colorHex: '#b8c6ff',
    emissiveHex: '#6d86ff',
    emissiveIntensity: 0.45,
    opacity: 0.8,
    category: 'metal',
    triviaKo:
      '1935년 위그너와 헌팅턴이 예측했다. 약 200만 기압을 넘으면 수소가 전자를 놓아 버리고 금속처럼 전기를 통한다. 목성 질량의 대부분이 이 상태이며, 그 대류가 지구의 2만 배에 달하는 자기 모멘트를 만든다. 실제 내부는 1만 K가 넘지만 본 공사 고시 응고점은 45 K다. 고시가 우선한다.',
  },

  // ───────────────────────────── 기체 ─────────────────────────────
  {
    id: 'carbon_dioxide',
    nameKo: '이산화탄소 분출 가스',
    nameEn: 'Carbon Dioxide Jet',
    formula: 'CO₂',
    state: 'gas',
    boilingPointK: null,
    freezingPointK: 194.7,
    frozenNameKo: '드라이아이스',
    frozenColorHex: '#f4f7fb',
    frozenDurability: 2,
    durability: 1,
    densityGcm3: 1.56,
    basePrice: 3,
    colorHex: '#dfe6f2',
    opacity: 0.5,
    category: 'volatile',
    triviaKo:
      '1기압에서는 액체 단계가 없어 194.7 K에서 곧장 기체로 승화한다. 액체가 되려면 5.1기압 이상이 필요하다. 화성 남극관은 겨울마다 대기의 4분의 1을 드라이아이스로 붙잡아 두고, 혜성 하틀리 2의 제트는 물이 아니라 이것이 동력이다. 무대 연출용으로도 쓰이나 본 현장에는 관객이 없다.',
  },
  {
    id: 'air',
    nameKo: '질소-산소 대기',
    nameEn: 'Nitrogen-Oxygen Air',
    formula: 'N₂/O₂',
    state: 'gas',
    boilingPointK: 77.4,
    liquidNameKo: '액화 공기', liquidColorHex: '#7cc4f5', liquidOpacity: 0.68,
    freezingPointK: 63,
    frozenNameKo: '질소 얼음',
    frozenColorHex: '#c4b5f5',
    frozenDurability: 4,
    durability: 1,
    densityGcm3: 0.0012,
    basePrice: 4,
    colorHex: '#a9d8ff',
    opacity: 0.45,
    category: 'volatile',
    triviaKo:
      '질소는 63.15 K에서, 산소는 54.36 K에서 언다. 고체 산소는 연한 하늘색이며 자석에 끌린다. 명왕성의 하트 모양 스푸트니크 평원은 질소 얼음 빙하다. 대기 중 산소가 21%나 되는 것은 누군가 광합성을 하고 있다는 강력한 증거이지만, 증거 채택 여부는 공사 감독관 재량이다.',
  },
  {
    id: 'hydrogen_helium',
    nameKo: '수소-헬륨 외피',
    nameEn: 'Hydrogen-Helium Envelope',
    formula: 'H₂/He',
    state: 'gas',
    boilingPointK: 20.3,
    liquidNameKo: '액체 수소-헬륨', liquidColorHex: '#e6a868', liquidOpacity: 0.74,
    freezingPointK: 14,
    frozenNameKo: '고체 수소',
    frozenColorHex: '#e8d0ba',
    frozenDurability: 6,
    durability: 2,
    densityGcm3: 0.16,
    basePrice: 12,
    colorHex: '#f2c48d',
    opacity: 0.6,
    category: 'volatile',
    triviaKo:
      '수소는 13.99 K에서 언다. 헬륨은 상압에서는 절대 영도에서도 얼지 않고 25기압 이상을 걸어야 고체가 되는 유일한 원소다. 토성 내부에서는 헬륨이 수소에 녹지 못하고 빗방울로 떨어지며 열을 낸다. 본 공사는 헬륨의 비협조를 "분할 납품"으로 처리하고 외피 전체를 14 K에 얼린 것으로 간주한다.',
  },
  {
    id: 'nebula_gas',
    nameKo: '성간 성운 가스',
    nameEn: 'Interstellar Nebula Gas',
    formula: 'H₂ + CO + dust',
    state: 'gas',
    boilingPointK: null,
    freezingPointK: 10,
    frozenNameKo: '성간 서리',
    frozenColorHex: '#e8d0ba',
    frozenDurability: 5,
    durability: 2,
    densityGcm3: 1.0e-20,
    basePrice: 14,
    colorHex: '#ff9ec7',
    emissiveHex: '#c84f8f',
    emissiveIntensity: 0.4,
    opacity: 0.5,
    category: 'volatile',
    triviaKo:
      '분자 구름의 온도는 10~20 K, 밀도는 1 cm³당 분자 수백~수만 개로 지구 최고의 실험실 진공보다 희박하다. 20 K 아래로 내려가면 일산화탄소가 먼지 알갱이에 얼어붙는 "동결 소실"이 실제로 관측된다. 분홍빛은 656.3 nm의 수소 알파선이다. 복셀 한 칸이 수백 광년이므로 인건비는 별도 청구한다.',
  },
  {
    id: 'dark_matter',
    nameKo: '암흑 물질 필라멘트',
    nameEn: 'Dark Matter Filament',
    formula: 'χ (WIMP?)',
    state: 'gas',
    boilingPointK: null,
    freezingPointK: 0.01,
    frozenNameKo: '암흑 결정',
    frozenColorHex: '#7b6cff',
    frozenDurability: 90,
    durability: 40,
    densityGcm3: 1.0e-24,
    basePrice: 120,
    colorHex: '#5a4fb0',
    emissiveHex: '#3b2f8f',
    emissiveIntensity: 0.5,
    opacity: 0.45,
    category: 'exotic',
    requiresFreeze: true,
    triviaKo:
      '우주 물질의 약 85%. 1933년 프리츠 츠비키가 머리털자리 은하단에서, 1970년대 베라 루빈이 은하 회전 곡선에서 그 존재를 드러냈다. 빛과도 곡괭이와도 상호작용하지 않아 얼리기 전에는 연장이 그냥 통과한다. 정체가 밝혀지지 않았으므로 과세는 "추정 과표"로 한다.',
  },

  // ──────────────────────────── 플라스마 ────────────────────────────
  {
    id: 'stellar_plasma',
    nameKo: '항성 광구 플라스마',
    nameEn: 'Stellar Photosphere Plasma',
    formula: 'H⁺/e⁻',
    state: 'plasma',
    boilingPointK: null,
    freezingPointK: 48,
    frozenNameKo: '항성 유리',
    frozenColorHex: '#5577cc',
    frozenDurability: 22,
    durability: 5,
    densityGcm3: 2.0e-7,
    basePrice: 24,
    colorHex: '#ffd76a',
    emissiveHex: '#ffb52e',
    emissiveIntensity: 1.6,
    opacity: 0.82,
    category: 'plasma',
    triviaKo:
      '태양 광구는 약 5,772 K이고 밀도는 지구 해수면 공기의 수천 분의 1에 불과하다. 중심에서 만들어진 광자는 무작위로 튕기며 1만~17만 년에 걸쳐 표면에 도착한다. 지금 보이는 빛은 석기 시대 재고품이다. 응고점 48 K는 은하 건설교통부 고시값이며, 물리학의 반대 의견은 참고 자료로 편철되었다.',
  },
  {
    id: 'fusion_core_plasma',
    nameKo: '핵융합 노심 플라스마',
    nameEn: 'Fusion Core Plasma',
    formula: '⁴He²⁺ + H⁺ (p-p chain)',
    state: 'plasma',
    boilingPointK: null,
    freezingPointK: 24,
    frozenNameKo: '축퇴 헬륨 잉곳',
    frozenColorHex: '#ffffff',
    frozenDurability: 70,
    durability: 12,
    densityGcm3: 150,
    basePrice: 85,
    colorHex: '#fff6d8',
    emissiveHex: '#ffffff',
    emissiveIntensity: 2.0,
    opacity: 0.85,
    category: 'plasma',
    triviaKo:
      '태양 중심은 1,570만 K, 밀도 150 g/cm³로 납의 13배다. 그런데도 단위 부피당 출력은 약 276 W/m³로 퇴비 더미와 비슷하다. 별이 밝은 것은 뜨거워서가 아니라 그저 엄청나게 크기 때문이다. 매초 400만 톤의 질량이 빛으로 사라지며, 이 손실분은 철거 물량에서 공제하지 않는다.',
  },
  {
    id: 'star_cluster',
    nameKo: '성단',
    nameEn: 'Star Cluster',
    formula: '10⁴~10⁶ ★',
    state: 'plasma',
    boilingPointK: null,
    freezingPointK: 48,
    frozenNameKo: '성단 결정괴',
    frozenColorHex: '#eaf6ff',
    frozenDurability: 16,
    durability: 8,
    densityGcm3: 1.0e-21,
    basePrice: 60,
    colorHex: '#9fd8ff',
    emissiveHex: '#bfe6ff',
    emissiveIntensity: 1.4,
    opacity: 0.8,
    category: 'plasma',
    triviaKo:
      '구상 성단은 수십만 개의 별이 지름 수십 광년 안에 뭉친 것으로 대부분 나이가 120억 년을 넘는다. 오메가 센타우리에는 약 1,000만 개가 들어 있다. 은하 축척에서는 복셀 한 칸이 성단 하나다. 그 안의 행성 수백만 개에는 개별 통지서를 발송하지 않고 일괄 공고로 갈음한다.',
  },
  {
    id: 'event_horizon',
    nameKo: '사건의 지평선',
    nameEn: 'Event Horizon',
    formula: 'r = 2GM/c²',
    state: 'plasma',
    boilingPointK: null,
    freezingPointK: 0.01,
    frozenNameKo: '호킹 동결 특이점',
    frozenColorHex: '#2a1b4d',
    frozenDurability: 380,
    durability: 380,
    densityGcm3: 1.0e3,
    basePrice: 900,
    colorHex: '#080612',
    emissiveHex: '#ff7b39',
    emissiveIntensity: 0.9,
    opacity: 0.85,
    category: 'exotic',
    requiresFreeze: true,
    triviaKo:
      '궁수자리 A*는 태양 질량의 430만 배이고 슈바르츠실트 반지름은 약 1,200만 km다. 호킹 온도는 질량에 반비례해서 이 정도 블랙홀은 10⁻¹⁴ K 수준, 우주배경복사(2.725 K)보다 훨씬 차갑다. 증발은커녕 살이 찌는 중이다. 0.01 K "호킹 동결" 공법은 물리학과의 합의 없이 본 공사가 단독 고시했다.',
  },
  {
    id: 'coprolite_slag',
    nameKo: '압축 광재 배설물',
    nameEn: 'Coprolite Slag',
    formula: '(Fe,Si)Oₓ · 슬래그 결석',
    state: 'solid',
    freezingPointK: null,
    frozenNameKo: null,
    frozenColorHex: null,
    frozenDurability: null,
    durability: 140,
    densityGcm3: 9.8,
    basePrice: 0,
    colorHex: '#4f4335',
    opacity: 1,
    category: 'silicate',
    noYield: true,
    triviaKo:
      '야생 암석 포식자가 귀금속과 규산염의 영양분만 쪽 빨아먹고 소화가 안 된 찌꺼기를 위석처럼 고압 압축해 배설한 광재 덩어리다. 경도가 어지간한 합금 뺨치지만 시장에서는 매입 자체를 거부한다. 철거 진행률 계산에는 꼬박꼬박 잡혀서 현장 반장들의 혈압을 올린다.',
  },
  {
    id: 'obsidian_glass',
    nameKo: '흑요석 유리',
    nameEn: 'Obsidian Glass',
    formula: 'SiO₂ (비정질)',
    state: 'solid',
    freezingPointK: null,
    frozenNameKo: null,
    frozenColorHex: null,
    frozenDurability: null,
    durability: 9,
    densityGcm3: 2.4,
    basePrice: 8,
    colorHex: '#282438',
    opacity: 1,
    category: 'silicate',
    triviaKo:
      '화산 지대의 규질 용암이 결정 격자를 만들 틈도 없이 급랭해 굳은 천연 유리. 깨질 때 면도날 같은 파편이 튀어 장갑이 자주 찢어지지만, 공사는 산재 대신 "비품 손망실"로 처리한다.',
  },
  {
    id: 'ice_crystal',
    nameKo: '고압 얼음 VII',
    nameEn: 'Ice VII',
    formula: 'H₂O (Ice VII)',
    state: 'solid',
    freezingPointK: null,
    frozenNameKo: null,
    frozenColorHex: null,
    frozenDurability: null,
    durability: 18,
    densityGcm3: 1.65,
    basePrice: 14,
    colorHex: '#8ce4ff',
    opacity: 1,
    category: 'ice',
    triviaKo:
      '수만 기압이 넘는 외계 바다 밑이나 얼음 거인의 맨틀에서 만들어지는 입방정 고압 얼음. 평범한 얼음과 달리 상온에서도 웬만해선 녹지 않으며, 곡괭이를 대면 수정처럼 맑은 파열음을 낸다.',
  },
  {
    id: 'bismuth_crystal',
    nameKo: '비스무트 계단 결정',
    nameEn: 'Hopper Bismuth',
    formula: 'Bi (호퍼 결정)',
    state: 'solid',
    freezingPointK: null,
    frozenNameKo: null,
    frozenColorHex: null,
    frozenDurability: null,
    durability: 16,
    densityGcm3: 9.78,
    basePrice: 28,
    colorHex: '#9d7ce8',
    emissiveHex: '#5eead4',
    emissiveIntensity: 0.35,
    opacity: 1,
    category: 'metal',
    triviaKo:
      '모서리가 중심보다 빨리 자라 계단 피라미드 모양으로 형성된 비스무트 호퍼 결정. 얇은 산화막이 빛을 간섭해 무지갯빛 광택을 띠며, 은하 건축자재 위원회는 이를 "불필요하게 화려한 중금속"으로 분류한다.',
  },
  {
    id: 'pyrite_vein',
    nameKo: '황철석(바보금)',
    nameEn: 'Pyrite',
    formula: 'FeS₂',
    state: 'solid',
    freezingPointK: null,
    frozenNameKo: null,
    frozenColorHex: null,
    frozenDurability: null,
    durability: 7,
    densityGcm3: 5.01,
    basePrice: 4,
    colorHex: '#d6b44c',
    opacity: 1,
    category: 'metal',
    triviaKo:
      '황동빛 금속 광택 때문에 수습 철거원들이 노다지를 캤다고 환호하게 만드는 이황화철. 정산 영수증을 받아 보고서야 진짜 금 시세의 10분의 1도 안 된다는 사실을 깨닫고 조용히 시말서를 쓴다.',
  },
  {
    id: 'liquid_sulfur',
    nameKo: '용융 유황',
    nameEn: 'Molten Sulfur',
    formula: 'S₈ (액체)',
    state: 'liquid',
    boilingPointK: 717.8,
    gasNameKo: '유황 증기', gasColorHex: '#f5c96b', gasOpacity: 0.50,
    freezingPointK: 388,
    frozenNameKo: '결정 유황',
    frozenColorHex: '#f5dc52',
    frozenDurability: 8,
    durability: 5,
    densityGcm3: 1.82,
    basePrice: 12,
    colorHex: '#e89c28',
    opacity: 0.78,
    category: 'volatile',
    triviaKo:
      '이오 같은 화산 위성 표면을 핏빛과 주황빛으로 물들이며 흐르는 용융 유황 바다. 717.8 K를 넘기면 유황 증기로 기화하지만, 어는점이 388 K로 높아 조금만 식혀도 샛노란 유황 결정으로 굳어 곡괭이로 떼어 낼 수 있다.',
  },
  {
    id: 'superfluid_helium',
    nameKo: '초유체 헬륨',
    nameEn: 'Superfluid Helium',
    formula: '⁴He (He-II)',
    state: 'liquid',
    boilingPointK: 4.22,
    gasNameKo: '헬륨 가스', gasColorHex: '#ccebff', gasOpacity: 0.45,
    freezingPointK: 2.17,
    frozenNameKo: '고체 헬륨',
    frozenColorHex: '#d9f2ff',
    frozenDurability: 42,
    durability: 25,
    densityGcm3: 0.145,
    basePrice: 60,
    colorHex: '#a6d8ff',
    opacity: 0.58,
    category: 'volatile',
    triviaKo:
      '2.17 K의 람다점 아래에서 점성이 0이 되어 그릇 벽면을 거슬러 기어오르는 ⁴He 유체. 현장 양동이에 담아 두면 어느새 뚜껑 틈으로 탈출하므로 다이슨 냉각기로 극저온 고착시켜야 회수된다.',
  },
  {
    id: 'neutron_crust',
    nameKo: '핵파스타 지각',
    nameEn: 'Nuclear Pasta Crust',
    formula: 'n⁰ (라자냐 상)',
    state: 'solid',
    freezingPointK: null,
    frozenNameKo: null,
    frozenColorHex: null,
    frozenDurability: null,
    durability: 240,
    densityGcm3: 1.0e14,
    basePrice: 220,
    colorHex: '#9fb6ff',
    emissiveHex: '#6388ff',
    emissiveIntensity: 0.55,
    opacity: 1,
    category: 'exotic',
    triviaKo:
      '중성자별 외피에서 양성자와 중성자가 강한 핵력과 쿨롱 반발력 사이에서 줄다리기를 하며 스파게티·라자냐 모양으로 뭉친 초고밀도 물질. 우주에서 가장 단단한 물질로 꼽히지만 구내식당 점심 식단과는 아무 상관이 없다.',
  },
  {
    id: 'ancient_monolith',
    nameKo: '미확인 검은 석판',
    nameEn: 'Unknown Monolith',
    formula: '1 : 4 : 9 (미지 합금)',
    state: 'solid',
    freezingPointK: null,
    frozenNameKo: null,
    frozenColorHex: null,
    frozenDurability: null,
    durability: 160,
    densityGcm3: 14.2,
    basePrice: 310,
    colorHex: '#1d1f2e',
    emissiveHex: '#ffd166',
    emissiveIntensity: 0.3,
    opacity: 1,
    category: 'civilization',
    triviaKo:
      '정확히 1 : 4 : 9 비율로 깎여 있으며 어떤 공구로 두드려도 같은 주파수의 라(A)음을 울리는 정체불명의 유물. 인근 원시 생명체의 지능을 높여 준다는 소문이 있으나, 본 공사는 원칙대로 철거해 고철 경매에 넘긴다.',
  },
  {
    id: 'icm_plasma', nameKo: '은하단 내 플라스마', nameEn: 'Intracluster Plasma',
    formula: 'H⁺ + He²⁺', state: 'plasma', category: 'plasma',
    boilingPointK: null,
    freezingPointK: 12, frozenNameKo: '은하단 서리', frozenColorHex: '#9fcfff',
    durability: 380, frozenDurability: 180, densityGcm3: 1e-26, basePrice: 38,
    colorHex: '#ed79a6', opacity: 0.7,
    triviaKo:
      '은하와 은하 사이의 텅 빈 공간처럼 보이지만 실은 수천만 도의 희박한 플라스마가 가득 차 있다. 광학 망원경으로는 보이지 않아 측량반이 공실로 신고했다가, 은하단 관리사무소로부터 130억 년 치 공동 난방비를 소급 청구받았다.',
  },
  {
    id: 'carbon_diamond_core', nameKo: '탄소 다이아몬드 핵', nameEn: 'Carbon Diamond Core',
    formula: 'C', state: 'solid', category: 'carbon',
    freezingPointK: null, frozenNameKo: null, frozenColorHex: null,
    durability: 520, frozenDurability: null, densityGcm3: 3.52, basePrice: 65,
    colorHex: '#99d5ce', opacity: 1,
    triviaKo:
      '수명을 다한 별의 중심에서 탄소 원자가 초고압 결정 격자로 굳어 형성된 천체 규모의 다이아몬드. 굴절률이 지나치게 높아 감정사가 창고 벽에 비친 반사상까지 재고로 잡는 바람에 결산 장부를 세 번이나 다시 썼다.',
  },
  {
    id: 'dyson_panel', nameKo: '다이슨 집광판', nameEn: 'Dyson Panel',
    formula: 'Si + Al', state: 'solid', category: 'civilization',
    freezingPointK: null, frozenNameKo: null, frozenColorHex: null,
    durability: 420, frozenDurability: null, densityGcm3: 2.4, basePrice: 90,
    colorHex: '#d69e48', opacity: 1,
    triviaKo:
      '항성을 에워싸고 빛을 거둬들이던 초대형 집광 패널. 뒷면에는 원 시공사가 붙여 둔 정품 보증 스티커가 아직 멀쩡하지만, 약관 제9조에 따라 모항성을 먼저 철거하면 무상 A/S 기간도 즉시 소멸한다.',
  },
  {
    id: 'cosmic_web_strand', nameKo: '우주 그물 가닥', nameEn: 'Cosmic Web Strand',
    formula: 'H⁺ · He²⁺', state: 'plasma', category: 'plasma',
    boilingPointK: null,
    freezingPointK: 4, frozenNameKo: '그물 서리', frozenColorHex: '#c7bffa',
    durability: 850, frozenDurability: 420, densityGcm3: 1e-29, basePrice: 115,
    colorHex: '#a88dea', opacity: 0.7,
    triviaKo:
      '수억 광년에 걸쳐 은하와 은하단을 거미줄처럼 이어 주는 거대 플라스마 필라멘트. 얼린 뒤 한쪽 끝을 살짝 당겼더니 인접 관할 구역의 은하까지 딸려 오는 바람에 경계 측량 말뚝부터 다시 박기로 했다.',
  },
  {
    id: 'axion_mist', nameKo: '액시온 안개', nameEn: 'Axion Mist',
    formula: 'a', state: 'gas', category: 'volatile',
    boilingPointK: null,
    freezingPointK: 0.005, frozenNameKo: '액시온 성에', frozenColorHex: '#cad2ff',
    durability: 1100, frozenDurability: 520, densityGcm3: 1e-25, basePrice: 150,
    colorHex: '#8178c8', opacity: 0.7, requiresFreeze: true,
    triviaKo:
      '중력 저울에는 묵직하게 잡히지만 광학 검침기에는 전혀 포착되지 않는 극미량 소립자 안개. 육안 확인이 불가능하다는 이유로 한때 시야 불량 위험 수당이 지급되었으나, 동결 검침 공법이 도입된 날부로 수당은 칼같이 폐지되었다.',
  },
  {
    id: 'exotic_negative_matter', nameKo: '음질량 광석', nameEn: 'Exotic Negative Matter',
    formula: '−m', state: 'solid', category: 'exotic',
    freezingPointK: null, frozenNameKo: null, frozenColorHex: null,
    durability: 1400, frozenDurability: null, densityGcm3: -1, basePrice: 220,
    colorHex: '#449292', opacity: 1,
    triviaKo:
      '밀면 다가오고 들어 올리려 하면 오히려 발등을 향해 내려앉는 음의 질량 광석. 물류 창고 계근대에 올리자 영수증에 마이너스 중량이 찍혀 나왔고, 당황한 관세청은 반출 승인서 대신 납품 확인서를 발급해 주었다.',
  },
  {
    id: 'higgs_condensate', nameKo: '힉스 응축액', nameEn: 'Higgs Condensate',
    formula: 'Φ', state: 'liquid', category: 'exotic',
    boilingPointK: null,
    freezingPointK: 0.0005, frozenNameKo: '힉스 응축 결정', frozenColorHex: '#fde2f9',
    durability: 2600, frozenDurability: 1100, densityGcm3: 6, basePrice: 340,
    colorHex: '#db9ee0', opacity: 0.7, requiresFreeze: true,
    triviaKo:
      '우주의 모든 소립자에게 질량을 배정해 주는 힉스장이 농축된 미결 상태의 액체. 얼리기 전에 떠낸 시료는 저울에 올릴 때마다 무게가 제멋대로 바뀌는 탓에 화물 운송 보험 가입이 세 차례 연속 반려되었다.',
  },
  {
    id: 'topological_defect', nameKo: '위상 결함', nameEn: 'Topological Defect',
    formula: 'π₁', state: 'solid', category: 'exotic',
    freezingPointK: null, frozenNameKo: null, frozenColorHex: null,
    durability: 3400, frozenDurability: null, densityGcm3: 12, basePrice: 460,
    colorHex: '#de6973', opacity: 1,
    triviaKo:
      '초기 우주가 급격히 식으며 시공간을 이어 붙이던 과정에서 풀리지 않고 남은 거대한 위상 매듭. 준공 검사표에는 "마감 불량(경미)"으로 기재되어 있으나, 우주 전체의 하자 보수 보증 기간은 이미 138억 년 전에 만료되었다.',
  },
  {
    id: 'cmb_fossil_crust', nameKo: '배경복사 화석각', nameEn: 'CMB Fossil Crust',
    formula: 'SiO₂ · γ', state: 'solid', category: 'silicate',
    freezingPointK: null, frozenNameKo: null, frozenColorHex: null,
    durability: 1800, frozenDurability: null, densityGcm3: 2.8, basePrice: 280,
    colorHex: '#cbbb83', opacity: 1,
    triviaKo:
      '빅뱅 직후 38만 년 무렵의 우주배경복사 온도 요동이 그대로 얼룩처럼 각인된 화석 광물. 성실한 신입 인부가 걸레로 표면 얼룩을 말끔히 닦아 내는 바람에 유물 보존 등급과 경매 감정가가 동시에 바닥을 쳤다.',
  },
  {
    id: 'chronon_lattice', nameKo: '시간자 격자', nameEn: 'Chronon Lattice',
    formula: 'Δt', state: 'gas', category: 'ice',
    boilingPointK: null,
    freezingPointK: 0.00015, frozenNameKo: '시간자 얼음', frozenColorHex: '#cbfff6',
    durability: 5200, frozenDurability: 2200, densityGcm3: 0.1, basePrice: 680,
    colorHex: '#67cad1', opacity: 0.7, requiresFreeze: true,
    triviaKo:
      '시간의 최소 단위가 격자 형태로 얽혀 있어, 냉각 전에는 화물 한 덩어리의 앞면과 뒷면이 서로 다른 날짜에 도착한다. 극저온으로 얼려 입고한 상자조차 어제 날짜로 발행된 운송장을 붙여야 창고 전산망이 받아 준다.',
  },
  {
    id: 'bureaucratic_paperwork', nameKo: '결재 서류층', nameEn: 'Bureaucratic Paperwork',
    formula: '(C₆H₁₀O₅)ₙ', state: 'solid', category: 'civilization',
    freezingPointK: null, frozenNameKo: null, frozenColorHex: null,
    durability: 6500, frozenDurability: null, densityGcm3: 1.1, basePrice: 920,
    colorHex: '#eee1b0', opacity: 1,
    triviaKo:
      '보완 요구와 반려, 재상신을 억겁 동안 거듭하며 원안보다 수만 배 두꺼워진 순수 셀룰로스 공문 지층. 복셀 한 칸을 파쇄할 때마다 보존 기한 경과 여부를 확인하는 별지 서식이 두 장씩 새로 발행된다.',
  },
  {
    id: 'primordial_singularity', nameKo: '원시 특이점', nameEn: 'Primordial Singularity',
    formula: 't₀', state: 'plasma', category: 'exotic',
    boilingPointK: null,
    freezingPointK: 0.00005, frozenNameKo: '기원 결정', frozenColorHex: '#f4d3ff',
    durability: 9500, frozenDurability: 4000, densityGcm3: 100000000000000000000, basePrice: 1500,
    colorHex: '#66418c', opacity: 0.7, requiresFreeze: true,
    triviaKo:
      '우주 하나의 개장 시각과 물리 법칙 일체가 바늘끝보다 작은 한 점에 압축되어 있다. 출고 도중에 새 우주가 멋대로 개업하지 못하도록 검수 필증이 날인될 때까지 극저온 냉각기를 끄지 않는 것이 사내 안전 수칙이다.',
  },
] as const;

export const MATERIAL_BY_ID: Readonly<Record<MaterialId, MaterialDef>> = Object.fromEntries(
  MATERIALS.map((m) => [m.id, m]),
) as Record<MaterialId, MaterialDef>;

export function getMaterial(id: MaterialId): MaterialDef {
  return MATERIAL_BY_ID[id];
}

export function phaseColorHex(m: MaterialDef, phase: MaterialState, palette?: {
  colorHex?: string; frozenColorHex?: string;
}): string {
  if (phase === 'solid' && m.state !== 'solid') return palette?.frozenColorHex ?? m.frozenColorHex ?? m.colorHex;
  if (phase === 'liquid' && m.liquidColorHex) return m.liquidColorHex;
  if (phase === 'gas' && m.gasColorHex) return m.gasColorHex;
  return palette?.colorHex ?? m.colorHex;
}

export function isFluid(m: MaterialDef): boolean {
  return m.state !== 'solid';
}

/** 주어진 유효 온도에서 이 재질이 고체 취급(=정상 채굴 가능)인지 */
export function isSolidAt(m: MaterialDef, effectiveTempK: number): boolean {
  if (m.state === 'solid' || m.freezingPointK === null) return true;
  return effectiveTempK <= m.freezingPointK;
}

/** 주어진 유효 온도에서의 내구도 (hpScale 적용 전) */
export function durabilityAt(m: MaterialDef, effectiveTempK: number): number {
  if (m.state === 'solid' || m.frozenDurability === null) return m.durability;
  return isSolidAt(m, effectiveTempK) ? m.frozenDurability : m.durability;
}

/** 자원 저장고 분류. 업그레이드 비용은 재질이 아니라 이 분류 단위로 청구된다. */
export const MATERIAL_CATEGORIES: readonly MaterialCategory[] = [
  'silicate',
  'carbon',
  'metal',
  'ice',
  'volatile',
  'plasma',
  'exotic',
  'civilization',
] as const;

export const CATEGORY_INFO: Readonly<
  Record<MaterialCategory, { nameKo: string; glyph: string; colorHex: string; descKo: string }>
> = {
  silicate: {
    nameKo: '규산염 골재',
    glyph: '⛰️',
    colorHex: '#c9b79a',
    descKo: '암석형 천체의 기본 잔해. 흔하지만 모든 것의 재료다.',
  },
  carbon: {
    nameKo: '탄소 화합물',
    glyph: '⬢',
    colorHex: '#7ccf8a',
    descKo: '콘드라이트, 톨린, 생물권, 다이아몬드. 유기물이든 보석이든 장부상 같은 칸.',
  },
  metal: {
    nameKo: '금속 괴',
    glyph: '🔩',
    colorHex: '#aebccb',
    descKo: '철-니켈과 백금족, 그리고 서류상 금속으로 분류된 수소.',
  },
  ice: {
    nameKo: '얼음 블록',
    glyph: '🧊',
    colorHex: '#bfe9ff',
    descKo: '물과 암모니아. 냉각 설비의 냉매로 쓰인다.',
  },
  volatile: {
    nameKo: '휘발성 응축물',
    glyph: '💨',
    colorHex: '#f2c48d',
    descKo: '얼려야만 회수되는 기체들. 폭약과 연료의 원료.',
  },
  plasma: {
    nameKo: '항성 유리',
    glyph: '☀️',
    colorHex: '#ffd76a',
    descKo: '얼린 별 조각. 고급 장비의 동력원.',
  },
  exotic: {
    nameKo: '이종 물질',
    glyph: '🌀',
    colorHex: '#9d8cff',
    descKo: '뉴트로늄, 암흑 결정, 특이점 파편. 취급 주의 스티커가 통과해 버린다.',
  },
  civilization: {
    nameKo: '문명 폐자재',
    glyph: '🏙️',
    colorHex: '#f2c4d6',
    descKo: '철거된 도시에서 나온 고철과 기술 부품. 감정가가 높다.',
  },
};
