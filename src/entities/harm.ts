import type { ToolId } from '../data/index.ts';
import type { Entity } from './EntitySystem.ts';

export type HarmCause = { by: 'player'; toolId: ToolId } | { by: 'alien'; attackerId: number } | { by: 'environment' };

export function canHarm(target: Entity | { id: number; kind: 'cosmic' | 'evolved'; origin: string }, cause: HarmCause) {
  if (cause.by === 'alien') return cause.attackerId !== target.id;
  return cause.by !== 'player' || !(target.kind === 'alien' || target.kind === 'cosmic' || target.kind === 'evolved') || target.origin !== 'deployed';
}
