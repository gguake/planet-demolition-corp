import type {
  AbductionMode,
  BureaucraticEvent,
  LicenseLevelDef,
  MaterialCategory,
  MaterialId,
  MaterialState,
  ReceiptStamp,
  ToolId,
} from '../data/index.ts';

import type { Vec3 } from './rng.ts';
export type GamePhase = 'loading' | 'intro' | 'board' | 'site' | 'receipt' | 'ending';
export type EntityKind = 'robot' | 'alien' | 'cryo_tower' | 'dyson_cooler' | 'bomb' | 'cryo_bomb' | 'seismic_thumper' | 'nanite_hive' | 'entropy_inverter';
export type CreditReason =
  | 'voxel'
  | 'contract'
  | 'promotion'
  | 'bounty'
  | 'event'
  | 'consumable'
  | 'upgrade'
  | 'exchange'
  | 'debug' | 'cool' | 'leech' | 'policy' | 'fusion' | 'reroll' | 'achievement';

export interface Receipt {
  templateId: string;
  targetName: string;
  noticeNumber: string;
  elapsedSec: number;
  targetSec: number;
  voxelIncome: number;
  contractReward: number;
  baseContractReward: number;
  speedBonus: boolean;
  consumableSpend: number;
  net: number;
  xpGained: number;
  levelUps: LicenseLevelDef[];
  stamps: ReceiptStamp[];
  footerKo: string;
}

export interface GameEvents {
  'seismic:pulse': { pos: Vec3; radius: number };
  'nanite:pulse': { pos: Vec3; radius: number };
  'slicer:cut': { pos: Vec3; normal: Vec3; thickness: number };
  'shredder:tick': { pos: Vec3; radius: number };
  'crit:hit': { index: number; toolId: ToolId };
  'policy:bought': { id: string };
  'achievement:unlocked': { id: string };
  'achievement:claimed': { id: string; ids: string[] };
  'stipend:claimed': { ids: string[]; credits: number };
  'prestige:spinoff': { shares: number; prestige: number };
  'prestige:perk': { id: string; level: number };
  'board:changed': { size: number };
  'alien:fused': { key: string };
  'chain:record': { depth: number };
  'charge:beep': { id: number; remainingSec: number };
  'market:changed': { category: MaterialCategory | null; remainingSec: number };
  'ui:changed': { overlay: string | null };
  'phase:changed': { from: GamePhase; to: GamePhase };
  'credits:changed': { credits: number; delta: number; reason: CreditReason };
  'resources:changed': { category: MaterialCategory; amount: number };
  'license:xp': { xp: number; level: number };
  'license:levelup': { level: number; def: LicenseLevelDef; rankChanged: boolean };
  'upgrade:bought': { id: string; level: number };
  'tool:released': { toolId: ToolId };
  'tool:selected': { toolId: ToolId };
  'tool:used': { toolId: ToolId; index: number; cost: number; point?: Vec3; direction?: Vec3 };
  'tool:refused': {
    toolId: ToolId;
    reason: 'cooldown' | 'credits' | 'limit' | 'locked' | 'disabled' | 'no_target';
  };
  'beam:mode': { mode: AbductionMode };
  'voxel:placed': { index: number; material: MaterialId };
  'voxel:damaged': { index: number; hpRatio: number };
  'voxel:destroyed': {
    index: number;
    material: MaterialId;
    credits: number;
    units?: number;
    byToolId: ToolId | null;
    wasFrozen?: boolean;
    phase: MaterialState;
  };
  'voxel:frozen': { count: number; thawed: number; condensed?: number; boiled?: number };
  explosion: {
    x: number;
    y: number;
    z: number;
    radius: number;
    kind: 'bomb' | 'cryo' | 'boomer' | 'crusher';
    chainDepth: number;
  };
  'temp:changed': { tempK: number };
  'device:relocated': { id: number; kind: 'cryo_tower' | 'seismic_thumper'; pos: Vec3; up: Vec3; radius: number };
  'entity:spawned': { id: number; kind: EntityKind };
  'entity:damaged': { id: number; kind: EntityKind; pos: Vec3; up: Vec3; hpRatio: number; colorHex: string };
  'entity:removed': {
    id: number;
    kind: EntityKind;
    reason: 'recalled' | 'killed' | 'abducted' | 'expired' | 'bypassed' | 'thermal';
    thermalCause?: 'cold' | 'heat';
    pos?: Vec3;
    colorHex?: string;
  };
  speech: { entityId: number; textKo: string };
  'bay:changed': { used: number; capacity: number };
  'site:started': { templateId: string; seed: number; targetName: string };
  'site:completed': { receipt: Receipt };
  'site:abandoned': { templateId: string };
  'event:shown': { event: BureaucraticEvent };
  'event:resolved': { eventId: string; choice: 0 | 1; auto: boolean };
  toast: { textKo: string; tone: 'info' | 'good' | 'bad'; medalId?: string };
  'save:written': { at: number };
}

export class EventBus {
  private listeners: { [K in keyof GameEvents]?: Set<(event: GameEvents[K]) => void> } = {};

  on<K extends keyof GameEvents>(type: K, fn: (event: GameEvents[K]) => void): () => void {
    const bucket: Set<typeof fn> = this.listeners[type] ?? new Set();
    Object.assign(this.listeners, { [type]: bucket });
    bucket.add(fn);
    return () => {
      bucket.delete(fn);
    };
  }

  emit<K extends keyof GameEvents>(type: K, e: GameEvents[K]): void {
    this.listeners[type]?.forEach((fn) => fn(e));
  }
}
