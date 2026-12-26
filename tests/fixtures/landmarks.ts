import type { Landmark, PoseDetection, PoseFrame } from "../../src/contracts";

export function standing(center = 0.5): Landmark[] {
  const points = Array.from({ length: 33 }, () => ({
    x: center,
    y: 0.48,
    z: 0,
    visibility: 1,
  }));
  const set = (index: number, x: number, y: number, z = 0) => {
    points[index] = { x: center + x, y, z, visibility: 1 };
  };
  set(0, 0, 0.24, -0.045);
  set(2, -0.012, 0.23, -0.04);
  set(5, 0.012, 0.23, -0.04);
  set(7, -0.03, 0.24);
  set(8, 0.03, 0.24);
  set(11, -0.06, 0.34);
  set(12, 0.06, 0.34);
  set(23, -0.04, 0.52);
  set(24, 0.04, 0.52);
  set(25, -0.04, 0.65);
  set(26, 0.04, 0.65);
  set(27, -0.04, 0.82);
  set(28, 0.04, 0.82);
  return points;
}

export function horizontal(side = false) {
  const points = standing().map(({ x, y, ...point }) => ({
    ...point,
    x: y,
    y: x,
  }));
  if (side) {
    for (const [index, delta, depth] of [
      [11, -0.009, -0.045],
      [12, 0.009, 0.045],
      [23, -0.008, -0.038],
      [24, 0.008, 0.038],
    ] as const) {
      points[index] = { ...points[index]!, y: 0.5 + delta, z: depth };
    }
  }
  return points;
}

export function detection(center: number): PoseDetection {
  return { landmarks: standing(center) };
}

export function frame(
  timestampMs: number,
  ...detections: PoseDetection[]
): PoseFrame {
  return { timestampMs, width: 600, height: 600, detections };
}
