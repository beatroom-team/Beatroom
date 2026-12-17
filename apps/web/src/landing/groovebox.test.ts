import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { buildGroovebox } from "./groovebox";

/** Meshes whose geometry is a cylinder with this top radius: knobs (0.11), discs (0.6). */
function cylinders(group: THREE.Group, radiusTop: number): THREE.Mesh[] {
  const found: THREE.Mesh[] = [];
  group.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh || !(mesh.geometry instanceof THREE.CylinderGeometry)) return;
    if (Math.abs(mesh.geometry.parameters.radiusTop - radiusTop) < 1e-6) found.push(mesh);
  });
  return found;
}

/** Where a mesh is in the groovebox's own coordinates (the group sits at the origin). */
function at(box: { group: THREE.Group }, mesh: THREE.Object3D): THREE.Vector3 {
  box.group.updateMatrixWorld(true);
  return mesh.getWorldPosition(new THREE.Vector3());
}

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

  it("keeps every knob on the rear panel", () => {
    const box = buildGroovebox();
    const knobs = cylinders(box.group, 0.11);
    expect(knobs).toHaveLength(4);
    // The panel is 5.8 wide, centred; a knob is 0.12 at its base.
    for (const knob of knobs) expect(Math.abs(at(box, knob).x) + 0.12).toBeLessThanOrEqual(2.9);
  });

  it("flies the jog discs out with the keys, spinning, and brings them home at the top", () => {
    const box = buildGroovebox();
    const discs = cylinders(box.group, 0.6);
    expect(discs).toHaveLength(2);
    box.update(0, { progress: 0, viewer });
    const rest = discs.map((d) => at(box, d));

    box.update(1, { progress: 1, viewer });
    const flying = discs.map((d) => at(box, d));
    for (const [i, pos] of flying.entries()) {
      expect(pos.distanceTo(viewer)).toBeLessThan(rest[i]!.distanceTo(viewer));
      expect(pos.distanceTo(rest[i]!)).toBeGreaterThan(0.5);
    }
    // Still spinning in flight: the disc turns about its own axis from frame to frame.
    const turn = (t: number) => {
      box.update(t, { progress: 1, viewer });
      return discs[0]!.parent!.rotation.y;
    };
    expect(turn(2)).not.toBeCloseTo(turn(1));

    box.update(0, { progress: 0, viewer });
    for (const [i, disc] of discs.entries()) {
      expect(at(box, disc).distanceTo(rest[i]!)).toBeLessThan(0.02);
    }
  });

  it("leaves the discs' wells and light rings on the board", () => {
    const box = buildGroovebox();
    const wells = cylinders(box.group, 0.68);
    expect(wells).toHaveLength(2);
    box.update(0, { progress: 0, viewer });
    const rest = wells.map((w) => at(box, w));
    box.update(0, { progress: 1, viewer });
    for (const [i, well] of wells.entries()) expect(at(box, well).distanceTo(rest[i]!)).toBe(0);
  });
});
