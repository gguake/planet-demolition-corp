import type { MaterialId } from './materials.ts';

// Seed 0, sampled once per template. Checked against generation by verify-generation.
export const COSMIC_REFERENCE: Readonly<Record<string, Partial<Record<MaterialId, number>>>> = {
  spiral_galaxy: {"dark_matter":4743,"star_cluster":14757,"nebula_gas":2822,"regolith":2975,"stellar_plasma":959,"fusion_core_plasma":304,"event_horizon":203},
  ring_galaxy: {"dark_matter":5044,"star_cluster":16970,"nebula_gas":1637,"stellar_plasma":3125,"event_horizon":251,"fusion_core_plasma":272},
  elliptical_galaxy: {"dark_matter":1305,"star_cluster":18817,"stellar_plasma":4709,"fusion_core_plasma":700,"event_horizon":203},
  quasar_galaxy: {"dark_matter":3204,"star_cluster":9274,"fusion_core_plasma":2841,"stellar_plasma":4037,"neutron_crust":6923,"nebula_gas":520,"superfluid_helium":964,"event_horizon":437},
  local_group: {"star_cluster":7101,"icm_plasma":25058,"dyson_panel":1430,"carbon_diamond_core":677},
  virgo_cluster: {"star_cluster":13760,"carbon_diamond_core":790,"icm_plasma":19055,"dyson_panel":1884},
  bullet_cluster: {"dark_matter":9394,"star_cluster":4110,"dyson_panel":578,"carbon_diamond_core":256,"icm_plasma":22375},
  laniakea_filament: {"axion_mist":12446,"cosmic_web_strand":16605,"exotic_negative_matter":13540,"carbon_diamond_core":1993},
  great_attractor: {"cosmic_web_strand":20419,"axion_mist":17668,"exotic_negative_matter":5327,"carbon_diamond_core":1072},
  bootes_void_shell: {"cosmic_web_strand":26533,"axion_mist":15708,"exotic_negative_matter":861},
  wormhole_throat: {"topological_defect":19832,"cmb_fossil_crust":26664,"higgs_condensate":6481},
  false_vacuum_bubble: {"cmb_fossil_crust":16599,"topological_defect":30812,"higgs_condensate":7410},
  cosmic_string_knot: {"higgs_condensate":9471,"topological_defect":37961,"cmb_fossil_crust":6045},
  baby_universe: {"cmb_fossil_crust":32369,"chronon_lattice":25710,"primordial_singularity":4756},
  brane_collision: {"chronon_lattice":43567,"topological_defect":14469,"higgs_condensate":5747,"primordial_singularity":4252},
  bureaucratic_archive_universe: {"chronon_lattice":14690,"bureaucratic_paperwork":47334,"primordial_singularity":3937},
};
