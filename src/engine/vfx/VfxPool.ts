import * as THREE from 'three';

interface SpriteParticle {
  sprite: THREE.Sprite;
  vel: THREE.Vector3;
  life: number;
  maxLife: number;
  startScale: number;
  endScale: number;
  startOpacity: number;
  rotSpeed: number;
}

interface SparkParticle {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  life: number;
  maxLife: number;
  startScale: number;
  endScale: number;
  startOpacity: number;
}

function createSoftSmokeTexture(): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.clearRect(0, 0, size, size);
  const lobes = [
    { x: 64, y: 64, r: 54, a: 0.72 },
    { x: 46, y: 58, r: 36, a: 0.45 },
    { x: 82, y: 60, r: 34, a: 0.42 },
    { x: 62, y: 46, r: 32, a: 0.38 },
    { x: 66, y: 80, r: 30, a: 0.32 },
  ];

  for (const l of lobes) {
    const g = ctx.createRadialGradient(l.x, l.y, l.r * 0.08, l.x, l.y, l.r);
    g.addColorStop(0, `rgba(255,255,255,${l.a})`);
    g.addColorStop(0.55, `rgba(245,248,252,${l.a * 0.55})`);
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(l.x, l.y, l.r, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

export class VfxPool {
  private group = new THREE.Group();
  private smokeSprites: SpriteParticle[] = [];
  private sparks: SparkParticle[] = [];
  private smokeTex: THREE.CanvasTexture | null;
  private sparkGeo = new THREE.BoxGeometry(1, 1, 1);

  constructor(scene: THREE.Scene) {
    this.smokeTex = createSoftSmokeTexture();
    scene.add(this.group);
  }

  private pushSprite(
    pos: { x: number; y: number; z: number },
    vel: THREE.Vector3,
    scale: number,
    endScale: number,
    life: number,
    color: number,
    startOpacity: number,
    additive = false
  ): void {
    const mat = new THREE.SpriteMaterial({
      map: this.smokeTex ?? undefined,
      color,
      transparent: true,
      opacity: startOpacity,
      depthWrite: false,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    });
    const sprite = new THREE.Sprite(mat);
    sprite.position.set(pos.x, pos.y, pos.z);
    sprite.scale.setScalar(scale);
    mat.rotation = Math.random() * Math.PI * 2;
    this.group.add(sprite);

    this.smokeSprites.push({
      sprite,
      vel,
      life,
      maxLife: life,
      startScale: scale,
      endScale,
      startOpacity,
      rotSpeed: (Math.random() - 0.5) * 0.85,
    });
  }

  spawnSmoke(
    pos: { x: number; y: number; z: number },
    scale = 2.6,
    life = 0.85,
    color = 0xe2e8f0,
    startOpacity = 0.42
  ): void {
    this.pushSprite(
      pos,
      new THREE.Vector3(
        (Math.random() - 0.5) * 3,
        (Math.random() - 0.25) * 3,
        (Math.random() - 0.5) * 3
      ),
      scale * 1.4,
      scale * 3.4,
      life,
      color,
      startOpacity,
      false
    );
  }

  spawnHitSpark(pos: { x: number; y: number; z: number }, isMissile: boolean): void {
    const count = isMissile ? 14 : 5;
    for (let i = 0; i < count; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: i % 2 === 0 ? 0xffc857 : 0xff7a1a,
        transparent: true,
        opacity: 0.92,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(this.sparkGeo, mat);
      mesh.position.set(pos.x, pos.y, pos.z);
      const speed = isMissile ? 90 : 50;
      const life = isMissile ? 0.55 : 0.24;
      this.group.add(mesh);
      this.sparks.push({
        mesh,
        vel: new THREE.Vector3(
          (Math.random() - 0.5) * speed,
          (Math.random() - 0.5) * speed,
          (Math.random() - 0.5) * speed
        ),
        life,
        maxLife: life,
        startScale: isMissile ? 3.2 : 1.4,
        endScale: 0.1,
        startOpacity: 0.92,
      });
    }
  }

  spawnFlareBurst(pos: { x: number; y: number; z: number }): void {
    for (let i = 0; i < 12; i++) {
      const side = i % 2 === 0 ? 1 : -1;
      this.pushSprite(
        { x: pos.x, y: pos.y - 1.5, z: pos.z },
        new THREE.Vector3(
          side * (24 + Math.random() * 28),
          -18 - Math.random() * 14,
          (Math.random() - 0.5) * 32
        ),
        6.5,
        1.8,
        1.15 + Math.random() * 0.45,
        i % 3 === 0 ? 0xffffff : 0xfbbf24,
        0.95,
        true
      );
    }
  }

  spawnExplosion(pos: { x: number; y: number; z: number }): void {
    // Soft additive core fireballs
    for (let i = 0; i < 7; i++) {
      this.pushSprite(
        {
          x: pos.x + (Math.random() - 0.5) * 14,
          y: pos.y + (Math.random() - 0.5) * 14,
          z: pos.z + (Math.random() - 0.5) * 14,
        },
        new THREE.Vector3(
          (Math.random() - 0.5) * 32,
          (Math.random() - 0.2) * 26,
          (Math.random() - 0.5) * 32
        ),
        18,
        62,
        0.85 + Math.random() * 0.35,
        i < 3 ? 0xfff3d6 : 0xff7b1c,
        0.9,
        true
      );
    }

    // Soft dark smoke plume
    for (let i = 0; i < 10; i++) {
      this.spawnSmoke(
        {
          x: pos.x + (Math.random() - 0.5) * 22,
          y: pos.y + (Math.random() - 0.5) * 18,
          z: pos.z + (Math.random() - 0.5) * 22,
        },
        11 + Math.random() * 6,
        1.7 + Math.random() * 0.7,
        0x334155,
        0.6
      );
    }

    // Debris sparks
    this.spawnHitSpark(pos, true);
  }

  update(dt: number): void {
    for (let i = this.smokeSprites.length - 1; i >= 0; i--) {
      const p = this.smokeSprites[i];
      p.life -= dt;
      if (p.life <= 0) {
        this.group.remove(p.sprite);
        p.sprite.material.dispose();
        this.smokeSprites.splice(i, 1);
        continue;
      }

      const t = 1 - p.life / p.maxLife;
      p.sprite.position.addScaledVector(p.vel, dt);
      p.vel.multiplyScalar(0.96);
      const scale = p.startScale + (p.endScale - p.startScale) * t;
      p.sprite.scale.setScalar(scale);
      p.sprite.material.rotation += p.rotSpeed * dt;
      p.sprite.material.opacity = Math.max(0, (1 - t) * p.startOpacity);
    }

    for (let i = this.sparks.length - 1; i >= 0; i--) {
      const s = this.sparks[i];
      s.life -= dt;
      if (s.life <= 0) {
        this.group.remove(s.mesh);
        (s.mesh.material as THREE.Material).dispose();
        this.sparks.splice(i, 1);
        continue;
      }

      const t = 1 - s.life / s.maxLife;
      s.mesh.position.addScaledVector(s.vel, dt);
      s.vel.multiplyScalar(0.95);
      const scale = s.startScale + (s.endScale - s.startScale) * t;
      s.mesh.scale.setScalar(scale);
      (s.mesh.material as THREE.MeshBasicMaterial).opacity = Math.max(0, (1 - t) * s.startOpacity);
    }

    while (this.smokeSprites.length > 220) {
      const old = this.smokeSprites.shift();
      if (old) {
        this.group.remove(old.sprite);
        old.sprite.material.dispose();
      }
    }
    while (this.sparks.length > 100) {
      const old = this.sparks.shift();
      if (old) {
        this.group.remove(old.mesh);
        (old.mesh.material as THREE.Material).dispose();
      }
    }
  }

  dispose(): void {
    for (const p of this.smokeSprites) {
      this.group.remove(p.sprite);
      p.sprite.material.dispose();
    }
    this.smokeSprites = [];
    for (const s of this.sparks) {
      this.group.remove(s.mesh);
      (s.mesh.material as THREE.Material).dispose();
    }
    this.sparks = [];
    this.sparkGeo.dispose();
    this.smokeTex?.dispose();
  }
}
