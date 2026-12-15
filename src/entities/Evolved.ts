import { bioSoft } from '../data/bio.ts';
import { distance } from '../world/Surface.ts';
import { applyDamage } from '../world/damage.ts';
import { factor, has } from './CosmicEntity.ts';
import type { CosmicEcology, Evolved } from './CosmicEntity.ts';

function divide(eco: CosmicEcology, a: Evolved) {
  if (eco.workers.filter(b => has(b,'breeder')).length < 12)
    eco.evolve(a.primary,a.secondary,eco.point(),a.origin,true);
}

export function updateFauna(eco: CosmicEcology, dt: number) {
  const { site, now, efficiency: x } = eco, g = site.grid;
  let extension = 0;
  for (const a of eco.fauna) {
    if (a.origin === 'native') {
      if (a.next <= now) { a.pos = eco.point(); a.next = now + 16; }
      continue;
    }
    extension = Math.max(extension,.05*factor(a,'chrono_turtle'));
    if (has(a,'bureaucrat_crab')) site.hasDeployedCrab = true;
    if (has(a,'intelligent') && a.next <= now) {
      const interval = has(a,'chrono_turtle') ? 18 : 30;
      if (a.next > 1 && a.colonies.length < 4) a.colonies.push(eco.point());
      a.next = now + interval / bioSoft(x,.5);
    }
    for (const id of [a.primary,a.secondary]) {
      if (!id || (a.timers[id] ?? 0) > now) continue;
      const f = factor(a,id), power = eco.hp*x*f, reach = bioSoft(x,.6);
      const wait = (duration: number) => { a.timers[id] = now + duration / bioSoft(x,.5); };
      switch (id) {
        case 'intelligent':
          a.colonies.forEach((p,i) => {
            const j = g.nearestExposed(p,() => true,g.size*2,true);
            if (j < 0) return;
            const at = a.colonies[i] = g.worldOf(j);
            if (!i) a.pos = at;
            eco.blast(at,2*reach,power*.15);
          });
          wait(1.2);
          break;
        case 'predator': {
          const prey = eco.fauna.find(b => b.origin === 'native');
          if (prey) {
            a.pos = prey.pos;
            eco.remove(prey);
            if (++a.meals % 3 === 0) eco.credit(.004 * Math.max(0, site.template.baseRewardCredits + site.tally.voxelIncome - site.tally.consumableSpend));
            if (has(a,'breeder')) divide(eco,a);
          }
          wait(4/f);
          break;
        }
        case 'breeder': divide(eco,a); wait(14/f); break;
        case 'boomer':
          eco.blast(a.pos,6*reach + Math.min(3,a.meals/5),power*.35);
          a.pos = eco.point();
          a.timers[id] = now+18;
          break;
        case 'sonic_burrower': {
          const r = 5*reach;
          g.forEachInSphere(a.pos.x,a.pos.y,a.pos.z,r,i => {
            const special = g.materialDef(i)?.requiresFreeze || g.materialDef(i)?.category === 'exotic';
            applyDamage(site,i,power*.12,{toolId:null,fluid:{ damageMult:1,yieldMult:1 },yieldMult:1,
              armorPiercePct: has(a,'void_leech') && special ? .15 : 0});
          });
          if (eco.wild && distance(eco.wild.pos,a.pos) <= r+3) eco.stun(eco.wild,.6*f);
          a.pos = eco.point();
          wait(4);
          break;
        }
        case 'lithovore': case 'void_leech': case 'thermovore': {
          const heat = id === 'thermovore', leech = id === 'void_leech';
          const wanted = (i: number) => heat ? g.phaseOf(i) === 'plasma' :
            !leech || g.materialDef(i)?.category === 'exotic' || !!g.materialDef(i)?.requiresFreeze;
          const target = g.nearestExposed(a.pos,wanted,g.size*2,true);
          if (target >= 0) {
            a.pos = g.worldOf(target);
            const before = g.activeCount;
            g.forEachInSphere(a.pos.x,a.pos.y,a.pos.z,1.5*reach,i => {
              if (!wanted(i)) return;
              applyDamage(site,i,power*.32,{ toolId:null, harvestPlasma:heat,
                armorPiercePct: (heat ? 0 : leech ? .45 : .3)*bioSoft(x,.35)*f,
                yieldMult: !heat && !leech ? 1.25 : 1, fluid:{damageMult:1,yieldMult:.8} });
            });
            if (!heat && !leech) a.meals += before-g.activeCount;
          }
          wait(target < 0 ? 6 : 1.4);
          break;
        }
        default: a.timers[id] = now + 60; // Passive traits are resolved at the point of use.
      }
    }
  }
  site.bonusTargetSec += dt*extension;
}

export function evolvedYield(eco: CosmicEcology, p: Evolved['pos'], exotic: boolean) {
  let appraisal = 0, duplicate = 0, doubleBonus = false, resources = 0;
  for (const a of eco.workers) {
    if (exotic) resources += .12*factor(a,'void_leech');
    if (distance(p,a.pos) <= 10) appraisal += .15*factor(a,'metallic_gleaner');
    if (has(a,'quantum_slime') && a.colonies.some(q => distance(q,p) <= 10)) {
      duplicate += .08*factor(a,'quantum_slime');
      doubleBonus ||= has(a,'metallic_gleaner');
    }
  }
  const extra = duplicate > 0 && eco.sys.rng() < Math.min(.15,duplicate) ? 1 : 0;
  return { credits: 1 + extra + Math.min(.6,appraisal)*(doubleBonus ? 1+extra : 1), units: (1+extra)*(1+resources) };
}
