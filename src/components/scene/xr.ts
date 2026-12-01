import type { WebGLRenderer } from 'three';

/** Holds the renderer so the DOM-side XR button can start a session. Experimental, optional. */
let renderer: WebGLRenderer | null = null;

export function registerRenderer(gl: WebGLRenderer | null): void {
  renderer = gl;
  if (gl) gl.xr.enabled = true;
}

export async function xrSupported(): Promise<boolean> {
  try {
    const xr = (navigator as Navigator & { xr?: XRSystem }).xr;
    return !!xr && (await xr.isSessionSupported('immersive-vr'));
  } catch {
    return false;
  }
}

/** Start an immersive session with the viewer standing at the probe location. */
export async function enterXR(at: { x: number; z: number }, onEnd: () => void): Promise<void> {
  const xr = (navigator as Navigator & { xr?: XRSystem }).xr;
  if (!xr || !renderer) throw new Error('WebXR is not available');
  const session = await xr.requestSession('immersive-vr', { optionalFeatures: ['local-floor'] });
  renderer.xr.setReferenceSpaceType('local-floor');
  await renderer.xr.setSession(session);
  const ref = renderer.xr.getReferenceSpace();
  if (ref && typeof XRRigidTransform !== 'undefined') {
    renderer.xr.setReferenceSpace(
      ref.getOffsetReferenceSpace(new XRRigidTransform({ x: -at.x, y: 0, z: -at.z })),
    );
  }
  session.addEventListener('end', onEnd);
}
