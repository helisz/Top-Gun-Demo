declare module 'n8ao' {
  import type { Pass } from 'postprocessing';
  import type { Camera, Scene } from 'three';

  export interface N8AOConfiguration {
    aoRadius: number;
    intensity: number;
    halfRes: boolean;
    distanceFalloff?: number;
    color?: unknown;
  }

  export class N8AOPostPass extends Pass {
    configuration: N8AOConfiguration;
    constructor(scene: Scene, camera: Camera, width?: number, height?: number);
  }
}
