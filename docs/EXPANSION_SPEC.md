# 행성철거공사 확장 사양 · Task 1A-ii

기존 천체 24종을 유지하고 지정된 17종을 추가해 **41종**을 수록했다. 재질은 8개 분류에 53종, 장비는 16종, 면허는 20단계다. 표준·대체 경로는 각각 50계약이며 47번째 정산에서 20급이 열린다.

## 계약과 면허

각 등급에서 2계약을 끝내면 짝수 면허, 5계약을 끝내면 다음 등급의 홀수 면허에 도달한다. T10에서는 20급에서 멈춘다. XP는 계약 완료 시 지급한다. 시간 목표는 단축 장려금을 받는 기준이다. 모든 천체의 격자 한 변은 최대 33칸이다.

| 등급 | 천체 수 | 시작 면허 / 누적 XP | 계약 XP | 예상 복셀 범위 | 목표 초 | 현장 물가 |
|---|---:|---:|---:|---:|---:|---:|
| T1 소행성대 | 5 | 1 / 0 | 100 | 1,094–1,381 | 96–112 | 1 |
| T2 암석 행성 | 6 | 3 / 500 | 220 | 1,924–2,826 | 131–158 | 5 |
| T3 거대 행성 | 5 | 5 / 1,600 | 420 | 2,096–3,717 | 150–182 | 35 |
| T4 항성 | 5 | 7 / 3,700 | 700 | 2,903–4,445 | 162–180 | 260 |
| T5 항성계 | 4 | 9 / 7,200 | 1,100 | 932–1,398 | 175–186 | 2,200 |
| T6 은하 | 4 | 11 / 12,700 | 1,600 | 1,275–1,687 | 163–186 | 16,000 |
| T7 은하단 | 3 | 13 / 20,700 | 2,250 | 1,656–2,266 | 175 | 38,000 |
| T8 우주 필라멘트 | 3 | 15 / 31,950 | 3,050 | 1,595–2,651 | 175 | 72,000 |
| T9 시공간 이상체 | 3 | 17 / 47,200 | 4,000 | 2,787–3,259 | 180 | 125,000 |
| T10 다중우주 | 3 | 19 / 67,200 | 5,200 | 1,789–3,673 | 190 | 210,000 |

20급 누적 XP는 77,600이다. `chairman`은 13–14급, `architect`는 15–18급, `multiverse_ceo`는 19–20급이다. 전역 업그레이드 상한은 화물 자석 16, 광석 순도 24, 격리 수용소 12, 시장 협상술 18이다.

### 신규 공고

| 등급 | 면허와 템플릿 ID |
|---|---|
| T3 | 5급 `hot_jupiter`, 6급 `ringed_megagiant` |
| T4 | 8급 `white_dwarf` |
| T5 | 9급 `pulsar_system`, 10급 `dyson_swarm_system` |
| T7 | 13급 `local_group` · `virgo_cluster`, 14급 `bullet_cluster` |
| T8 | 15급 `laniakea_filament` · `great_attractor`, 16급 `bootes_void_shell` |
| T9 | 17급 `wormhole_throat` · `false_vacuum_bubble`, 18급 `cosmic_string_knot` |
| T10 | 19급 `baby_universe` · `brane_collision`, 20급 `bureaucratic_archive_universe` |

## 재질과 냉각

| 등급 | MaterialId | 분류 / 상태 | 어는점 K | 기본 / 동결 내구도 | 기본가 | 동결 필수 |
|---|---|---|---:|---:|---:|---|
| 7 | `icm_plasma` | plasma / plasma | 12 | 380 / 180 | 38 | — |
| 7 | `carbon_diamond_core` | carbon / solid | — | 520 / — | 65 | — |
| 7 | `dyson_panel` | civilization / solid | — | 420 / — | 90 | — |
| 8 | `cosmic_web_strand` | plasma / plasma | 4 | 850 / 420 | 115 | — |
| 8 | `axion_mist` | volatile / gas | 0.005 | 1100 / 520 | 150 | 필수 |
| 8 | `exotic_negative_matter` | exotic / solid | — | 1400 / — | 220 | — |
| 9 | `higgs_condensate` | exotic / liquid | 0.0005 | 2600 / 1100 | 340 | 필수 |
| 9 | `topological_defect` | exotic / solid | — | 3400 / — | 460 | — |
| 9 | `cmb_fossil_crust` | silicate / solid | — | 1800 / — | 280 | — |
| 10 | `chronon_lattice` | ice / gas | 0.00015 | 5200 / 2200 | 680 | 필수 |
| 10 | `bureaucratic_paperwork` | civilization / solid | — | 6500 / — | 920 | — |
| 10 | `primordial_singularity` | exotic / plasma | 0.00005 | 9500 / 4000 | 1500 | 필수 |

`MIN_TEMPERATURE_K`는 1 µK다. 1 K 이상은 종전 표기, 그 아래는 mK, 1 mK 미만은 µK로 표시한다. 엔트로피 역전기는 기본 10 µK, 바닥 온도 업그레이드 후 1 µK에 도달한다. 동결 필수 재질은 유효 온도가 어는점 이하여야 처음 언다. 재용융은 어는점의 1.12배를 넘을 때 일어난다. 급속 동결은 동결 필수 재질을 건너뛴다. 기존 초유체 거인의 헬륨은 2.17 K에서 언다. 6급 냉각기 개조 `cryo_helium`을 구입하면 전역 바닥이 8 K에서 2 K로 내려간다.

## Phase 2 생성 규약

`BodyStructure`에 `ClusterStructure`, `FilamentStructure`, `ShellAnomalyStructure`가 추가됐다. 세 구조의 합집합은 `ExpansionStructure`다. `BodyArchetype`의 동명 분류는 목록명 생성에도 쓰인다. `bootes_void_shell`은 T8에 속하는 구형 경계이므로 생성기 분기는 항상 `structure.kind`로 결정한다.

**공통 좌표와 추첨.** 한 변이 N인 홀수 격자에서 c=(N−1)/2다. 정수 중심 좌표 p=(x,y,z)의 각 성분은 −c부터 +c까지다. `createExpansionSampler(structure, N)`를 현장당 한 번 만들고 각 좌표에서 한 번 호출한다. 빈 좌표는 undefined, 후보 좌표의 `VoxelPlacement`는 점유 확률 `coverage`와 상대 가중치 `materials`를 갖는다. 점유를 추첨한 뒤 재질 j를 확률 wⱼ/Σw로 고른다. 점유 확률이 1인 층도 재질 추첨 대상이다. 한 좌표에는 한 재질만 놓는다.

`estimateBody`는 같은 격자를 순회하며 각 재질에 coverage × wⱼ/Σw를 더한다. 부피·총 HP·매각가는 반올림 전 재질별 기대량에서 산출한다. 층 계수 u는 각 구조의 지역 반지름이다. 구간은 [rMin,rMax)이고 가장 바깥층은 u=1을 포함한다. 보이는 패치를 만들 때에도 가중치의 주변확률과 점유 확률을 보존한다. 아래의 길이는 복셀 단위이며 각도는 라디안이다.

### ClusterStructure · 은하 핵과 다리

- `nodeCount`를 n, `spreadRadiusVoxels`를 S, `nodeRadiusRange`를 [a,b]라 둔다. i=0…n−1에서 θ=2πi/n이다. 핵 중심은 (S cosθ, 0.25S sin(2θ), S sinθ), 반지름 Rᵢ=a+(b−a)i/(n−1)이다. 템플릿은 n≥2를 쓴다.
- 노드 순서대로 중심 거리 d를 검사한다. d≤Rᵢ/2이면 `coreLayers`에 u=2d/Rᵢ, d≤Rᵢ이면 `outerLayers`에 u=2d/Rᵢ−1을 적용한다. 겹침에서는 먼저 맞은 노드가 소유한다.
- 첫 `bridgeCount`개 노드에서 다음 노드로 선분을 잇는다. 마지막 노드의 다음은 0번이다. 선분 AB의 최근접점은 A+clamp(((p−A)·(B−A))/|B−A|²,0,1)(B−A)다. 거리가 1.35 이하면 `bridgeMaterial`을 놓는다. 이 재질은 생략할 수 있다.
- 남은 칸이 어느 노드든 d≤Rᵢ+1을 만족하면 `haloCoverage` 확률로 `haloMaterial`을 놓는다. 재질을 생략하면 헤일로는 비어 있다. 여러 헤일로가 겹쳐도 점유 추첨은 한 번이다.

### FilamentStructure · 가닥과 교차 매듭

- `strands`가 n일 때 i번째 가닥의 방위각 α=πi/n, 고도 β=0.38 cos(2α)다. 단위축 v=(cosα cosβ, sinβ, sinα cosβ)다. 모든 가닥은 원점을 지난다.
- |p|≤J=`junctionRadiusVoxels`이면 `coreLayers`에 u=|p|/J를 적용한다. 그 밖에서는 |p·v|≤c−2인 가닥만 남기고 d=min √max(0, |p|²−(p·v)²)를 구한다. 후보가 없으면 빈 칸이다.
- d≤r=`strandRadiusVoxels`이면 `sheathLayers`에 u=d/r을 적용한다. r<d≤r+1이면 `dustCoverage` 확률로 `dustMaterial`을 놓는다. 재질을 생략하면 먼지도 생략한다.

### ShellAnomalyStructure · 시공간 경계

R=c×`outerRadiusFrac`, C=c×`coreRadiusFrac`, t=`shellThicknessVoxels`, ρ=√(x²+z²), r=|p|다. r≤C이면 `coreLayers`에서 u=r/C인 재질을 먼저 선택한다. 나머지 칸에서 아래 식으로 깊이 D를 구한다. 0≤D≤t이면 `shellLayers`에 u=1−D/t를 적용한다.

| style | 깊이 또는 단면 판정 |
|---|---|
| `vacuum_bubble` | D=R−r |
| `wormhole` | ρ≥0.48R에서 D=R−r. 그 외에는 열린 축 구멍이다. |
| `archive_cube` | D=R−max(\|x\|,\|y\|,\|z\|) |
| `brane_pair` | ρ≤R에서 D=t−2 abs(abs(y)−0.36R). 바깥은 비운다. 두 막의 두께는 각각 t다. |
| `string_knot` | A=1.5 atan2(z,x), h=ρ−0.64R, dᵣ=0.22R cos A, dᵧ=0.27R sin A. L=min(hypot(h−dᵣ,y−dᵧ), hypot(h+dᵣ,y+dᵧ)). D=1.35t−L. 같은 방위각을 두 번 지나는 (2,3) 매듭의 두 단면이다. |

핵과 껍질에 배정되지 않은 곳에서만 문 고리를 판정한다. k=`portalRingCount`(기본 0)일 때 i=0…k−1, 높이 Hᵢ=R((i+1)/(k+1)−0.5)다. hypot(ρ−0.44R,y−Hᵢ)≤0.9이면 `throatMaterial`을 놓는다. 재질이 생략되면 고리를 만들지 않는다.

## 신규 장비

1–11번 장비의 기존 단축키와 순서를 보존한다. 12–16번은 다음과 같다. 설치비·사용료는 `getToolUsageCost`, 스탯은 `getToolStat`으로 읽는다. 업그레이드마다 고유 가격 곡선, 자원 비용, 상한이 있다.

| 키 / 코드 | 도구, 면허 | 입력과 비용 | 동작 |
|---|---|---|---|
| = / Equal | `seismic_thumper`, 4급 | 설치, 대당 | 표면에 고정한다. 매 `pulseIntervalSec`초마다 `aoeRadius` 안에 `power` 피해를 주고 외계인을 `stunSec`초 기절시킨다. |
| Z / KeyZ | `nanite_swarm`, 8급 | 설치, 대당 | 같은 방식으로 군집이 범위를 절삭한다. 군집이 파괴한 복셀의 크레딧에만 `1+creditSharePct`를 곱한다. 자원은 기본 수량을 지급한다. |
| X / KeyX | `entropy_inverter`, 13급 | 설치, 대당 | `coolingKps`로 `floorTempK`까지 냉각한다. `auraRadius` 안에서는 가장 강한 `auraTempFactor` 하나만 유효하다. |
| C / KeyC | `dimensional_slicer`, 15급 | 클릭, 회당 | 조준점의 시선 법선 평면에서 거리 ≤ `sliceThickness/2`인 칸을 절단한다. `cooldownSec` 후 재발사한다. |
| V / KeyV | `reality_shredder`, 19급 | 누름, 틱당 | `ticksPerSec`에 맞춰 매 틱 `costPerTick` 기반 요금을 먼저 징수한 뒤 조준 반경 `aoeRadius`를 분쇄한다. 잔액이 모자라면 해당 틱을 중단한다. |

설치 장비는 `maxUnits`를 확인하고 `costMult`가 반영된 설치비를 한 번 청구한다. 절단기와 분쇄기의 복셀당 피해는 면허 피해 배율 × power + armorPiercePct × 최대 HP다. 두 장비가 파괴한 복셀의 크레딧과 자원에 yieldMult를 곱한다. 미동결 유체의 피해·보상은 각 장비의 fluid 규칙으로 결정하며 동결 필수 재질의 면역을 먼저 검사한다.

## 50계약 검증 결과

아래는 두 명령의 결정적 시뮬레이션 결과다. 단위는 분:초이며 각 등급마다 5계약과 계약당 정산·이동 14초를 포함한다. 소수점 .5는 시뮬레이션 한 틱(0.5초)이다.

| 등급 | 표준 1.0 | 대체 1.0 | 표준 0.75 | 대체 0.75 |
|---|---:|---:|---:|---:|
| 1 | 7:51.5 | 8:52 | 11:02 | 16:40.5 |
| 2 | 10:00.5 | 8:17.5 | 12:50 | 10:39 |
| 3 | 11:40 | 12:02 | 16:27.5 | 16:02 |
| 4 | 11:23 | 11:44 | 14:33.5 | 15:30.5 |
| 5 | 11:02 | 9:10.5 | 13:42.5 | 11:24 |
| 6 | 11:46 | 11:31 | 15:09 | 14:47 |
| 7 | 12:03.5 | 12:00.5 | 18:46 | 18:15 |
| 8 | 10:46.5 | 11:40 | 16:32 | 15:58.5 |
| 9 | 12:27.5 | 12:45.5 | 17:34 | 16:21.5 |
| 10 | 13:04.5 | 12:49 | 17:48 | 17:21.5 |
| **합계** | **112:05** | **110:52** | **154:24.5** | **152:59.5** |

`node scripts/verify-balance.ts`와 `node scripts/verify-balance.ts --skill=0.75` 모두 종료 코드 0. 네 경로 모두 20급 도달, 경고·오류·소프트락·미동결 강행 0건. 무결성 검사 대상은 10등급, 53재질, 41천체, 16장비, 20면허, 76업그레이드다. 참조 배치를 신규 구조 12개 × 시드 4개로 추첨했을 때 최대 복셀 편차는 2.45%, 최대 동결 HP 편차는 2.11%였다.

탐욕 구매자는 2초마다 업그레이드를 검토하고 냉각·설치 대수를 지불한 만큼 반영한다. 레이저·분쇄기·무료 도구 중 지불 가능한 최고 수동 DPS를 택하고 수익성이 있는 재사용 장비를 추가한다. 군집·은하처럼 빈 공간이 많은 현장의 다중 타격에는 선형 점유율 근사 (복셀 수/N³)^(1/3)를 사용한다. 냉각은 전역 온도만으로 판정한다. 외계인·국소 냉각·팝업 보너스는 예상 시간에서 제외한다. 완료는 HP 기준 97% 근사이며 은하는 99%와 동결된 사건의 지평선 제거를 함께 검사한다. 실제 게임은 복셀 수 기준 완료 규칙을 따른다.

## Step 2/3 인계

- **Step 2 · 표시 데이터와 저장.** `flavorText.ts`에 세 직급의 명칭과 승급 공문을 등록한다. HUD·공고판의 `RANK_BY_ID` 접근과 20급 엔딩 조건을 확인한다. 기존 면허 저장은 누적 XP로 새 곡선을 적용할지, 이전 면허의 최소 XP를 보장할지 마이그레이션 시 정한다. 기존 재질 ID 및 장비 ID는 유지된다.
- **Phase 2 · 생성과 공고판.** `BodyGenerator.ts`에서 새 세 kind를 명시적으로 분기하고 공통 sampler의 결과를 기존 복셀 저장·노출·동결 초기화 단계에 연결한다. 공고판 미리보기에도 세 kind 분기를 추가한다. 생성한 실제 격자의 초기 수량과 완전 동결 HP를 같은 시드 집합에서 추정값과 비교해 ±15%를 확인한다. 현재 수치는 참조 배치 표본 기준이다.
- **Phase 2 · 장비와 조작.** `ToolSystem`에 다섯 action을 등록하고 툴바·입력에 12–16번 키를 연결한다. 설치물의 받침이 사라질 때 재배치, 현장 종료 시 정리, 펄스와 틱의 누적 시간, 피해의 최종 소유자, 장비별 회수 배율을 검증한다. 급격한 냉각에서는 온도 바닥을 차례로 통과시키고 바닥에서 능력이 충분하면 재가열을 상쇄한다.
- **Step 3 · 실측.** 표준·대체 경로의 단계별 시간, 동결 대기와 실제 정산 수입을 기록한다. 추정 오차가 크면 배치 점유율·재질 혼합·명중률·상점 비용 순으로 추적한 뒤 HP나 가격을 보정한다. `--breakdown`은 장비 기여도, `--calibrate`는 후보 hpScale을 출력한다.

