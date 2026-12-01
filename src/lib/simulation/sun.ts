/**
 * Simplified solar geometry (declination + hour angle). Uses local solar time, ignores the
 * equation of time, refraction and longitude offsets. Good enough to place shadows plausibly
 * for a generic latitude; not an ephemeris.
 */
const RAD = Math.PI / 180;

export interface SunPosition {
  /** Degrees clockwise from north. */
  azimuthDeg: number;
  /** Degrees above the horizon (negative = below). */
  elevationDeg: number;
}

export function sunPosition(latitudeDeg: number, dayOfYear: number, solarHour: number): SunPosition {
  const phi = latitudeDeg * RAD;
  // Cooper's approximation of solar declination.
  const decl = 23.44 * RAD * Math.sin((2 * Math.PI * (284 + dayOfYear)) / 365);
  // Hour angle: 15 degrees per hour from solar noon, positive in the afternoon.
  const H = 15 * RAD * (solarHour - 12);
  const sinEl = Math.sin(phi) * Math.sin(decl) + Math.cos(phi) * Math.cos(decl) * Math.cos(H);
  const el = Math.asin(Math.max(-1, Math.min(1, sinEl)));
  // Azimuth measured from south (west positive), then converted to "from north, clockwise".
  const azSouth = Math.atan2(Math.sin(H), Math.cos(H) * Math.sin(phi) - Math.tan(decl) * Math.cos(phi));
  let az = azSouth / RAD + 180;
  az = ((az % 360) + 360) % 360;
  return { azimuthDeg: az, elevationDeg: el / RAD };
}

/** Unit vector pointing TOWARD the sun in scene axes (x east, y up, z south). */
export function sunVector(p: SunPosition): [number, number, number] {
  const az = p.azimuthDeg * RAD;
  const el = p.elevationDeg * RAD;
  return [Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el)];
}

/** Unit vector (x, z) of the direction the wind travels TO, from a meteorological FROM bearing. */
export function windVector(windFromDeg: number): [number, number] {
  const to = (windFromDeg + 180) * RAD;
  return [Math.sin(to), -Math.cos(to)];
}

/**
 * Horizontal offset (x, z) from a target point toward the sun at which a horizontal shade element
 * at `height` must be centred so that its shadow falls on the target. Capped for low sun.
 */
export function sunwardOffset(p: SunPosition, height: number, cap = 12): { dx: number; dz: number } {
  if (p.elevationDeg <= 1) return { dx: 0, dz: 0 };
  const reach = Math.min(cap, height / Math.tan((p.elevationDeg * Math.PI) / 180));
  const az = (p.azimuthDeg * Math.PI) / 180;
  return { dx: Math.sin(az) * reach, dz: -Math.cos(az) * reach };
}
