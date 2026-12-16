import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { buildGroovebox } from "./groovebox";

/** Pads are the 0.12-wide boxes of the rack; keys and the case are larger. */
function padMeshes(group: THREE.Group): THREE.Mesh[] {
  const pads: THREE.Mesh[] = [];
  group.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    mesh.geometry.computeBoundingBox();
    const size = mesh.geometry.boundingBox!.getSize(new THREE.Vector3());
    if (Math.abs(size.x - 0.12) < 1e-6 && Math.abs(size.z - 0.22) < 1e-6) pads.push(mesh);
  });
  return pads;
}

describe("buildGroovebox", () => {
  // In front of and above the device, where the landing camera sits.
  const viewer = new THREE.Vector3(0, 6, 16);

  it("has a 4 × 16 pad rack", () => {
    expect(padMeshes(buildGroovebox().group)).toHaveLength(64);
  });

  it("flies the pads out one way: further each chapter, held at the end, home at the top", () => {
    const box = buildGroovebox();
    const pads = padMeshes(box.group);
    box.update(0, { progress: 0, viewer });
    const rest = pads.map((p) => p.position.clone());

    box.update(0, { progress: 0.5, viewer });
    const mid = pads.map((p) => p.position.distanceTo(viewer));
    for (const [i, pad] of pads.entries()) {
      expect(pad.position.distanceTo(viewer)).toBeLessThan(rest[i]!.distanceTo(viewer));
    }

    // The climax holds to the end of the story: nothing flies back to the keyboard.
    box.update(0, { progress: 1, viewer });
    for (const [i, pad] of pads.entries()) {
      expect(pad.position.distanceTo(viewer)).toBeLessThan(mid[i]!);
      expect(pad.position.distanceTo(rest[i]!)).toBeGreaterThan(0.5);
    }

    // Scrolling back to the top puts them home.
    box.update(0, { progress: 0, viewer });
    for (const [i, pad] of pads.entries()) {
      expect(pad.position.distanceTo(rest[i]!)).toBeLessThan(0.02);
      expect(pad.rotation.x).toBe(0);
    }
  });

  it("keeps the playhead bounce on landed pads", () => {
    const box = buildGroovebox();
    const pads = padMeshes(box.group);
    box.update(0, { progress: 0, viewer });
    const heights = new Set(pads.map((p) => p.position.y.toFixed(3)));
    // Lit pads under the playhead (step 0) sit lower than the rest.
    expect(heights.size).toBe(2);
  });
});
