import * as THREE from 'three';

interface Particle {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  life: number;
  maxLife: number;
  startScale: number;
  endScale: number;
  startOpacity: number;
}

export class VfxPool {
  private group = new THREE.Group();
  private particles: Particle[] = [];
  private smokeGeo = new THREE.SphereGeometry(1, 6, 6);
  private sparkGeo = new THREE.BoxGeometry(1, 1, 1);

  constructor(scene: THREE.Scene) {
    scene.add(this.group);
  }

  spawnSmoke(
    pos: { x: number; y: number; z: number },
    scale = 2.6,
    life = 0.85,
    color = 0xe2e8f0,
    startOpacity = 0.52
  ): void {
    const mat = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: startOpacity,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(this.smokeGeo, mat);
    mesh.position.set(pos.x, pos.y, pos.z);
    mesh.scale.setScalar(scale);
    this.group.add(mesh);

    this.particles.push({
      mesh,
      vel: new THREE.Vector3(
        (Math.random() - 0.5) * 3,
        (Math.random() - 0.3) * 3,
        (Math.random() - 0.5) * 3
      ),
      life,
      maxLife: life,
      startScale: scale,
      endScale: scale * 2.2,
      startOpacity,
    });
  }

  spawnHitSpark(pos: { x: number; y: number; z: number }, isMissile: boolean): void {
    const count = isMissile ? 14 : 5;
    for (let i = 0; i < count; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: i % 2 === 0 ? 0xffb703 : 0xfb8500,
        transparent: true,
        opacity: 0.95,
      });
      const mesh = new THREE.Mesh(this.sparkGeo, mat);
      mesh.position.set(pos.x, pos.y, pos.z);
      const speed = isMissile ? 90 : 50;
      const life = isMissile ? 0.55 : 0.25;
      this.group.add(mesh);
      this.particles.push({
        mesh,
        vel: new THREE.Vector3(
          (Math.random() - 0.5) * speed,
          (Math.random() - 0.5) * speed,
          (Math.random() - 0.5) * speed
        ),
        life,
        maxLife: life,
        startScale: isMissile ? 3.5 : 1.5,
        endScale: 0.1,
        startOpacity: 0.92,
      });
    }
  }

  spawnFlareBurst(pos: { x: number; y: number; z: number }): void {
    for (let i = 0; i < 12; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: i % 3 === 0 ? 0xffffff : 0xfbbf24,
        transparent: true,
        opacity: 0.98,
      });
      const mesh = new THREE.Mesh(this.smokeGeo, mat);
      mesh.position.set(pos.x, pos.y - 1.5, pos.z);
      this.group.add(mesh);
      const side = i % 2 === 0 ? 1 : -1;
      this.particles.push({
        mesh,
        vel: new THREE.Vector3(
          side * (24 + Math.random() * 28),
          -18 - Math.random() * 14,
          (Math.random() - 0.5) * 32
        ),
        life: 1.15 + Math.random() * 0.45,
        maxLife: 1.6,
        startScale: 2.8,
        endScale: 0.6,
        startOpacity: 0.98,
      });
    }
  }

  spawnExplosion(pos: { x: number; y: number; z: number }): void {
    // Core fireball
    for (let i = 0; i < 6; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: i < 3 ? 0xffedd5 : 0xf97316,
        transparent: true,
        opacity: 0.92,
      });
      const mesh = new THREE.Mesh(this.smokeGeo, mat);
      mesh.position.set(
        pos.x + (Math.random() - 0.5) * 14,
        pos.y + (Math.random() - 0.5) * 14,
        pos.z + (Math.random() - 0.5) * 14
      );
      this.group.add(mesh);
      this.particles.push({
        mesh,
        vel: new THREE.Vector3(
          (Math.random() - 0.5) * 35,
          (Math.random() - 0.2) * 28,
          (Math.random() - 0.5) * 35
        ),
        life: 0.85 + Math.random() * 0.4,
        maxLife: 1.25,
        startScale: 8,
        endScale: 34,
        startOpacity: 0.92,
      });
    }

    // Dark smoke plume
    for (let i = 0; i < 10; i++) {
      this.spawnSmoke(
        {
          x: pos.x + (Math.random() - 0.5) * 22,
          y: pos.y + (Math.random() - 0.5) * 18,
          z: pos.z + (Math.random() - 0.5) * 22,
        },
        7 + Math.random() * 5,
        1.8 + Math.random() * 0.8,
        0x334155
      );
    }

    // Debris sparks
    this.spawnHitSpark(pos, true);
  }

  update(dt: number): void {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        this.group.remove(p.mesh);
        (p.mesh.material as THREE.Material).dispose();
        this.particles.splice(i, 1);
        continue;
      }

      const t = 1 - p.life / p.maxLife;
      p.mesh.position.addScaledVector(p.vel, dt);
      p.vel.multiplyScalar(0.96);
      const scale = p.startScale + (p.endScale - p.startScale) * t;
      p.mesh.scale.setScalar(scale);

      const mat = p.mesh.material as THREE.MeshBasicMaterial;
      mat.opacity = Math.max(0, (1 - t) * p.startOpacity);
    }

    // Keep particle count bounded for smooth mobile FPS
    while (this.particles.length > 260) {
      const old = this.particles.shift();
      if (old) {
        this.group.remove(old.mesh);
        (old.mesh.material as THREE.Material).dispose();
      }
    }
  }

  dispose(): void {
    for (const p of this.particles) {
      this.group.remove(p.mesh);
      (p.mesh.material as THREE.Material).dispose();
    }
    this.particles = [];
    this.smokeGeo.dispose();
    this.sparkGeo.dispose();
  }
}
