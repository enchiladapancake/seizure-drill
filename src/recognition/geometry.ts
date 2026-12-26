import type { Landmark } from "../contracts";

export interface Point {
  x: number;
  y: number;
  z: number;
}

export const JOINT = {
  nose: 0,
  leftEye: 2,
  rightEye: 5,
  leftEar: 7,
  rightEar: 8,
  leftShoulder: 11,
  rightShoulder: 12,
  leftHip: 23,
  rightHip: 24,
  leftKnee: 25,
  rightKnee: 26,
  leftAnkle: 27,
  rightAnkle: 28,
} as const;

export const VISIBILITY_FLOOR = 0.55;

export function visible(
  point: Landmark | undefined,
  floor = VISIBILITY_FLOOR,
): point is Landmark {
  return (
    !!point &&
    point.visibility >= floor &&
    Number.isFinite(point.x) &&
    Number.isFinite(point.y) &&
    Number.isFinite(point.z) &&
    point.x >= 0 &&
    point.x <= 1 &&
    point.y >= 0 &&
    point.y <= 1
  );
}

export function joint(
  landmarks: readonly Landmark[],
  index: number,
  aspect: number,
  floor = VISIBILITY_FLOOR,
): Point | null {
  const point = landmarks[index];
  if (!visible(point, floor)) return null;
  return { x: point.x * aspect, y: point.y, z: point.z * aspect };
}

export function midpoint(a: Point, b: Point): Point {
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, z: (a.z + b.z) / 2 };
}

export function distance(
  a: Pick<Point, "x" | "y">,
  b: Pick<Point, "x" | "y">,
): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

export function torso(
  landmarks: readonly Landmark[],
  aspect: number,
  floor = VISIBILITY_FLOOR,
) {
  const ls = joint(landmarks, JOINT.leftShoulder, aspect, floor);
  const rs = joint(landmarks, JOINT.rightShoulder, aspect, floor);
  const lh = joint(landmarks, JOINT.leftHip, aspect, floor);
  const rh = joint(landmarks, JOINT.rightHip, aspect, floor);
  if (!ls || !rs || !lh || !rh) return null;
  const shoulders = midpoint(ls, rs);
  const hips = midpoint(lh, rh);
  return { ls, rs, lh, rh, shoulders, hips, length: distance(shoulders, hips) };
}

/** CSS-pixel video rectangle for object-fit: contain. */
export function contain(
  width: number,
  height: number,
  sourceWidth: number,
  sourceHeight: number,
) {
  const scale = Math.min(width / sourceWidth, height / sourceHeight);
  const fittedWidth = Math.min(width, sourceWidth * scale);
  const fittedHeight = Math.min(height, sourceHeight * scale);
  return {
    x: (width - fittedWidth) / 2,
    y: (height - fittedHeight) / 2,
    width: fittedWidth,
    height: fittedHeight,
  };
}
