/**
 * FeltForm proxy-engine coefficients. ALL numbers that shape the environmental proxies live here.
 *
 * These are illustrative coefficients chosen so that the proxies move in physically plausible
 * DIRECTIONS (more shade -> less direct sun; lighter, wetter ground -> cooler surface proxy).
 * They are not calibrated against measurements, UTCI, PET, CFD, EnergyPlus, Ladybug or Radiance,
 * and the outputs must never be reported as temperatures, wind speeds or comfort predictions.
 * See docs/simulation-assumptions.md.
 */
import type { MaterialId } from '../schemas';

export const ENGINE_VERSION = 'feltform-proxy-0.1.0';

export interface MaterialCoefficients {
  /** Fraction of sunlight reflected. Higher albedo -> less absorbed heat. */
  albedo: number;
  /** 0..1 relative capacity to store and re-release heat (dense, dark paving is high). */
  heatStorage: number;
  /** 0..1 relative evaporative cooling (moist planted ground is high). */
  evaporation: number;
  /** 0..1 rooting / soil support for trees. */
  permeability: number;
}

export const MATERIALS: Record<MaterialId, MaterialCoefficients> = {
  dark_paving: { albedo: 0.08, heatStorage: 0.85, evaporation: 0, permeability: 0 },
  standard_concrete: { albedo: 0.3, heatStorage: 0.65, evaporation: 0, permeability: 0.1 },
  light_permeable: { albedo: 0.45, heatStorage: 0.4, evaporation: 0.05, permeability: 0.6 },
  planted_ground: { albedo: 0.25, heatStorage: 0.25, evaporation: 0.18, permeability: 1 },
};

export const COEFFS = {
  /** Height above ground at which shadow rays start (m). Ground-level analysis. */
  rayOriginY: 0.1,
  /** Sun elevation whose sine counts as full direct-solar intensity (deg). */
  fullSunElevationDeg: 65,

  tree: {
    /** Trunk clearance below the crown (m). */
    trunkHeight: 2.2,
    /**
     * Beer-Lambert-like attenuation: transmission = exp(-k * density * chord / diameter).
     * A ray passing through the crown centre at density 0.9 keeps about 14% of the sun.
     */
    attenuationK: 2.2,
    /** Evapotranspiration cooling reach beyond the crown edge (m). */
    coolingReach: 3,
    /** Peak local cooling of the surface proxy per tree at density 1. */
    coolingStrength: 0.12,
    /** Upper bound of combined canopy cooling on one cell. */
    coolingCap: 0.2,
    /** Wind shelter strength of a crown at density 1 (porous obstacle). */
    shelterStrength: 0.55,
    /** Wake length as a multiple of the crown top height. */
    wakeFactor: 2.5,
  },

  building: {
    /** Wind shelter strength directly in the lee of a solid mass. */
    shelterStrength: 0.85,
    /** Wake length as a multiple of building height (heuristic, not CFD). */
    wakeFactor: 3,
    /** Corner acceleration band width as a fraction of building height. */
    cornerBandFactor: 0.4,
    /** Peak added wind exposure in the corner band. */
    cornerBoost: 0.22,
  },

  surface: {
    base: 0.12,
    /** Weight of absorbed direct sun: exposure * (1 - albedo). */
    absorbed: 0.55,
    /** Weight of stored heat: heatStorage * preset.heatLoad. */
    storage: 0.25,
    /** Weight of evaporative cooling. */
    evaporation: 1,
  },

  heatStress: {
    base: 0.05,
    /** Background heat of the weather preset. */
    preset: 0.3,
    /** Direct sun on the body. */
    solar: 0.35,
    /** Radiant / convective load from the ground, via the surface proxy. */
    surface: 0.25,
    /** Air movement reduces the proxy in warm presets. */
    wind: 0.2,
  },

  treeRisk: {
    base: 0.1,
    solar: 0.45,
    /** Mean heat storage of surrounding ground (5 x 5 cells) times heat load. */
    surroundingStorage: 0.3,
    /** Mean permeability (soil support) of surrounding ground reduces risk. */
    permeability: 0.25,
    preset: 0.15,
    neighbourhoodRadiusCells: 2,
    levels: { medium: 0.4, high: 0.6 },
  },

  uncertainty: {
    base: 0.12,
    /** Two or more simplified shading effects overlap on the cell. */
    overlappingShade: 0.15,
    /** Shade overlaps canopy cooling (two simplified effects combined). */
    shadeAndCooling: 0.08,
    /** Corner-acceleration heuristic is the least reliable part of the wind proxy. */
    cornerWind: 0.25,
    /** Low sun: long-shadow geometry and diffuse light are poorly represented. */
    lowSun: 0.15,
    /** A building above the calibrated demonstration height influences the cell. */
    outsideCalibratedHeight: 0.1,
    /** Context beyond the site boundary is missing. */
    edgeDistance: 4,
    edge: 0.12,
    levels: { medium: 0.3, low: 0.5 },
  },

  /** Cells at or above this shade fraction count as "shaded" for % coverage metrics. */
  shadedThreshold: 0.5,
} as const;

export function confidenceFromUncertainty(u: number): 'high' | 'medium' | 'low' {
  if (u < COEFFS.uncertainty.levels.medium) return 'high';
  if (u < COEFFS.uncertainty.levels.low) return 'medium';
  return 'low';
}

export function riskLevel(v: number): 'low' | 'medium' | 'high' {
  if (v >= COEFFS.treeRisk.levels.high) return 'high';
  if (v >= COEFFS.treeRisk.levels.medium) return 'medium';
  return 'low';
}
