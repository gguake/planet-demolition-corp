const paths = {
  pickaxe: 'M4 7q7-5 15 4l2 4-5-4-4-2-7 12-3-2 8-11z',
  drill: 'M3 5h11v7H9l-2 6H4l2-7H3z M14 7h4l4 2-4 2h-4 M16 7l-1 4',
  bomb: 'M9 7h6v3a7 7 0 1 1-6 0z M12 7V5q0-4 5-2 M18 5l2-1 M7 14l2-2',
  slave_robot: 'M4 8h16v12H4z M12 8V4m-2-1h4 M7 12h2m6 0h2 M9 16h6 M2 11v5m20-5v5',
  cryo_tower: 'M7 21h11l-3-9H9z M12 2v10 M7 5l10 5 M7 10l10-5 M5 21h15',
  abduction_beam: 'M3 10q9-7 18 0-9 6-18 0z M8 7q4-8 8 0 M8 15l-3 6m11-6 3 6m-7-6v5',
  cryo_bomb: 'M8 8l4-3 6 4 3 7-6 5-9-2-3-6z M7 14h10m-5-5v10m-4-9 8 8m0-8-8 8 M12 5V2h5',
  orbital_laser: 'M9 4l6 4-3 5-6-4z M15 9l5 3-2 4-5-3 M7 6L4 4 2 8l4 2 M10 14l-3 6m5-4-1 4',
  singularity_crusher: 'M20 13c0 7-12 10-16 3S8 1 16 5c7 4 3 13-4 12-6-1-6-9 0-9 4 0 6 5 2 6',
  dyson_cooler: 'M12 3a9 9 0 1 0 .1 0 M3 11q9 5 18 0 M5 6q4 14 13 13 M15 4q-8 8-5 17',
  hyperspace_bypass: 'M3 20 10 4h4l7 16h-6l-3-10-4 10z M3 5h3m12 2h4',
  seismic_thumper: 'M8 4h8v7H8z M12 11v6 M6 20l4-6m8 6-4-6 M3 20h18 M4 14q-2 2 0 4 M20 14q2 2 0 4',
  nanite_swarm: 'M12 3l6 4v6l-6 4-6-4V7z M12 8v4m-2-1 4-2 M4 18h2m12 0h2m-8 2v2',
    von_neumann_union: 'M12 2l9 6-3 11H6L3 8z M3 8l9 5 9-5M12 13v8',
  quasar_rig: 'M12 1v22M4 6l16 12M3 15l18-6M7 20l10-16',
  vacuum_collapse_post: 'M12 3a9 9 0 1 0 .01 0M12 7a5 5 0 1 1-.01 0',
  cosmic_menagerie: 'M4 9h16v11H4zM8 9V5h8v4M12 11v7m-4-4h8',
  nova_lance: 'M2 22L17 7m-4-3 7 7M15 2h7v7M4 13l7 7',
  heat_death_executor: 'M12 2l3 5v11H9V7z M5 10q7 4 14 0 M6 15q6-3 12 0 M6 21h12',
  stellar_excavator: 'M4 8l8-5 8 5-8 5z M4 8v7l5 3 M20 8v8l-8 5v-6 M2 19L22 6',
  crunch_hammer: 'M7 9V2h8l3 3v4 M14 2v4h4 M3 10h18v6H3z M6 13h12 M7 17v4m4-4v5m5-5v4',
  policies: 'M6 3h9l4 4v14H6z M15 3v4h4 M9 11h6 M9 15h4',
  medals: 'M8 3h8l-2 6h-4z M12 10a5 5 0 1 0 .1 0 M12 13l1 2 2 .3-1.5 1.4.4 2-1.9-1-1.9 1 .4-2-1.5-1.4 2-.3z',
  prestige: 'M12 2l4 8 6 2-5 5 1 6-6-3-6 3 1-6-5-5 6-2z',
  fusion: 'M7 4c0 5 10 5 10 10s-10 5-10 10 M17 4c0 5-10 5-10 10s10 5 10 10 M8 9h8m-8 6h8',
  reroll: 'M4 12a8 8 0 0 1 14-5l2-2v5h-5l2-2 M20 12a8 8 0 0 1-14 5l-2 2v-5h5l-2 2',
  lock: 'M6 10h12v10H6z M8 10V7a4 4 0 1 1 8 0v3 M12 14v2',
  board: 'M6 4h12v17H6z M9 8h6m-6 4h6m-6 4h4',
  guide: 'M2 5q6-2 10 1 4-3 10-1v14q-7-2-10 1-4-3-10-1z M12 6v14',
  mute: 'M3 9h4l5-5v16l-5-5H3z M16 9l6 6m0-6-6 6',
  sound: 'M3 9h4l5-5v16l-5-5H3z M16 8q4 4 0 8m3-11q7 7 0 14',
  settings: 'M3 7h7m4 0h7M3 17h12m4 0h2 M10 4v6h4V4z M15 14v6h4v-6z',
  exit: 'M12 4H5v16h7 M10 12h11m-4-4 4 4-4 4',
  terminal: 'M3 4h18v16H3z M6 9l3 3-3 3m5 0h5',
  star: 'M12 2l2 7 7 3-7 2-2 8-2-8-8-2 8-3z',
} as const;
export function icon(name: keyof typeof paths) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  const p = document.createElementNS(svg.namespaceURI, 'path');
  p.setAttribute('d', paths[name]);
  svg.append(p);
  return svg;
}
