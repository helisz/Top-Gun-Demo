import * as THREE from 'three';

interface TrailBuffer {
  points: THREE.Vector3[];
  alphas: number[];
  mesh: THREE.Mesh;
  posAttr: THREE.BufferAttribute;
  colAttr: THREE.BufferAttribute;
}

const MAX_POINTS = 28;
const TRAIL_HALF_WIDTH = 0.24;

/**
 * Renders smooth ribbon-based wingtip vapor contrails that intensify
 * during hard turns and High-G maneuvers.
 */
export class WingtipTrails {
  private group = new THREE.Group();
  private trails = new Map<string, { left: TrailBuffer; right: TrailBuffer }>();
  private tmpOffset = new THREE.Vector3();
  private tmpRight = new THREE.Vector3();

  constructor(scene: THREE.Scene) {
    scene.add(this.group);
  }

  private createTrail(): TrailBuffer {
    const vertCount = MAX_POINTS * 2;
    const positions = new Float32Array(vertCount * 3);
    const colors = new Float32Array(vertCount * 4);
    const indices: number[] = [];

    for (let i = 0; i < MAX_POINTS - 1; i++) {
      const a = i * 2;
      const b = a + 1;
      const c = a + 2;
      const d = a + 3;
      indices.push(a, b, c, b, d, c);
    }

    const geo = new THREE.BufferGeometry();
    const posAttr = new THREE.BufferAttribute(positions, 3);
    const colAttr = new THREE.BufferAttribute(colors, 4);
    geo.setAttribute('position', posAttr);
    geo.setAttribute('color', colAttr);
    geo.setIndex(indices);

    const mat = new THREE.MeshBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
    });

    const mesh = new THREE.Mesh(geo, mat);
    mesh.frustumCulled = false;
    this.group.add(mesh);

    return {
      points: [],
      alphas: [],
      mesh,
      posAttr,
      colAttr,
    };
  }

  private updateSingle(
    tb: TrailBuffer,
    tipPos: THREE.Vector3,
    rightDir: THREE.Vector3,
    emitAlpha: number,
    dt: number
  ): void {
    tb.points.unshift(tipPos.clone());
    tb.alphas.unshift(emitAlpha);

    if (tb.points.length > MAX_POINTS) {
      tb.points.pop();
      tb.alphas.pop();
    }

    const posArr = tb.posAttr.array as Float32Array;
    const colArr = tb.colAttr.array as Float32Array;
    const count = tb.points.length;

    for (let i = 0; i < MAX_POINTS; i++) {
      const idx = Math.min(i, Math.max(0, count - 1));
      const p = count > 0 ? tb.points[idx] : tipPos;
      const lifeFade = count > 1 ? 1 - i / (MAX_POINTS - 1) : 0;
      const alpha = count > 0 ? tb.alphas[idx] * lifeFade * lifeFade : 0;
      tb.alphas[idx] = Math.max(0, (tb.alphas[idx] ?? 0) - dt * 0.45);

      const hw = TRAIL_HALF_WIDTH * (0.65 + (1 - lifeFade) * 1.15);
      const vi = i * 2;
      posArr[vi * 3] = p.x - rightDir.x * hw;
      posArr[vi * 3 + 1] = p.y - rightDir.y * hw;
      posArr[vi * 3 + 2] = p.z - rightDir.z * hw;

      posArr[(vi + 1) * 3] = p.x + rightDir.x * hw;
      posArr[(vi + 1) * 3 + 1] = p.y + rightDir.y * hw;
      posArr[(vi + 1) * 3 + 2] = p.z + rightDir.z * hw;

      for (const k of [vi, vi + 1]) {
        colArr[k * 4] = 0.88;
        colArr[k * 4 + 1] = 0.94;
        colArr[k * 4 + 2] = 1.0;
        colArr[k * 4 + 3] = alpha;
      }
    }

    tb.posAttr.needsUpdate = true;
    tb.colAttr.needsUpdate = true;
  }

  updateAircraft(
    id: string,
    pos: THREE.Vector3,
    quat: THREE.Quaternion,
    wingSpanHalf: number,
    tailZOffset: number,
    gForce: number,
    afterburner: boolean,
    visible: boolean,
    dt: number
  ): void {
    let pair = this.trails.get(id);
    if (!pair) {
      pair = { left: this.createTrail(), right: this.createTrail() };
      this.trails.set(id, pair);
    }

    pair.left.mesh.visible = visible;
    pair.right.mesh.visible = visible;
    if (!visible) return;

    this.tmpRight.set(1, 0, 0).applyQuaternion(quat).normalize();
    const intensity = Math.max(0, Math.min(1, (gForce - 1.5) / 4.2 + (afterburner ? 0.14 : 0)));

    this.tmpOffset.set(-wingSpanHalf, -0.05, tailZOffset).applyQuaternion(quat).add(pos);
    this.updateSingle(pair.left, this.tmpOffset, this.tmpRight, intensity * 0.58, dt);

    this.tmpOffset.set(wingSpanHalf, -0.05, tailZOffset).applyQuaternion(quat).add(pos);
    this.updateSingle(pair.right, this.tmpOffset, this.tmpRight, intensity * 0.58, dt);
  }

  clear(): void {
    for (const pair of this.trails.values()) {
      this.group.remove(pair.left.mesh);
      this.group.remove(pair.right.mesh);
      pair.left.mesh.geometry.dispose();
      pair.right.mesh.geometry.dispose();
      (pair.left.mesh.material as THREE.Material).dispose();
      (pair.right.mesh.material as THREE.Material).dispose();
    }
    this.trails.clear();
  }

  dispose(): void {
    this.clear();
  }
}
