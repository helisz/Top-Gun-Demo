export class FixedTimestepLoop {
  readonly fixedStep: number;
  private accumulator = 0;
  private maxFrameDt: number;

  constructor(fixedHz = 60, maxFrameDt = 0.05) {
    this.fixedStep = 1 / fixedHz;
    this.maxFrameDt = maxFrameDt;
  }

  reset(): void {
    this.accumulator = 0;
  }

  advance(rawDt: number, onStep: (dt: number) => void): number {
    const clamped = Math.min(Math.max(rawDt, 0), this.maxFrameDt);
    this.accumulator += clamped;
    let steps = 0;
    while (this.accumulator >= this.fixedStep) {
      onStep(this.fixedStep);
      this.accumulator -= this.fixedStep;
      steps++;
    }
    return steps;
  }

  get alpha(): number {
    return this.accumulator / this.fixedStep;
  }
}
