import * as THREE from 'three';
import {
  BloomEffect,
  EffectComposer,
  EffectPass,
  RenderPass,
  ToneMappingEffect,
  ToneMappingMode,
  VignetteEffect,
} from 'postprocessing';
import { N8AOPostPass } from 'n8ao';

export type QualityTier = 'low' | 'medium' | 'high';

export class PostFxPipeline {
  private composer: EffectComposer | null = null;
  private quality: QualityTier = 'medium';
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;

  constructor(
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    camera: THREE.PerspectiveCamera,
    initialQuality: QualityTier = 'medium'
  ) {
    this.renderer = renderer;
    this.scene = scene;
    this.camera = camera;
    this.setQuality(initialQuality);
  }

  setQuality(tier: QualityTier): void {
    this.quality = tier;
    this.dispose();

    const width = this.renderer.domElement.clientWidth || window.innerWidth;
    const height = this.renderer.domElement.clientHeight || window.innerHeight;

    if (tier === 'low') {
      this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.25));
      this.composer = null;
      return;
    }

    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, tier === 'high' ? 2 : 1.5));

    try {
      const composer = new EffectComposer(this.renderer, {
        frameBufferType: THREE.HalfFloatType,
      });
      composer.addPass(new RenderPass(this.scene, this.camera));

      if (tier === 'high') {
        const n8ao = new N8AOPostPass(this.scene, this.camera, width, height);
        n8ao.configuration.aoRadius = 4.0;
        n8ao.configuration.intensity = 1.1;
        n8ao.configuration.halfRes = true;
        composer.addPass(n8ao);
      }

      const bloom = new BloomEffect({
        mipmapBlur: true,
        luminanceThreshold: 0.92,
        intensity: 0.45,
      });
      const toneMapping = new ToneMappingEffect({ mode: ToneMappingMode.ACES_FILMIC });
      const vignette = new VignetteEffect({ offset: 0.34, darkness: 0.36 });

      composer.addPass(new EffectPass(this.camera, bloom, toneMapping, vignette));
      composer.setSize(width, height);
      this.composer = composer;
    } catch {
      // Safe fallback to direct WebGL rendering if postfx fails on a constrained GPU
      this.composer = null;
    }
  }

  getQuality(): QualityTier {
    return this.quality;
  }

  resize(width: number, height: number): void {
    if (this.composer) {
      this.composer.setSize(width, height);
    }
  }

  render(): void {
    if (this.composer) {
      this.composer.render();
    } else {
      this.renderer.render(this.scene, this.camera);
    }
  }

  dispose(): void {
    if (this.composer) {
      this.composer.dispose();
      this.composer = null;
    }
  }
}
