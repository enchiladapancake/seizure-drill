import { useLayoutEffect, useRef } from "react";
import type { Landmark } from "../contracts";
import type { ImagePoint } from "../evaluation/annotations";
import type { TrackingFrame } from "../recognition/tracker";
import { contain, visible } from "../recognition/geometry";

export interface OverlaySettings {
  skeleton: boolean;
  landmarks: boolean;
  visibility: boolean;
}

const JOINTS = [
  [11, 12],
  [11, 13],
  [13, 15],
  [12, 14],
  [14, 16],
  [11, 23],
  [12, 24],
  [23, 24],
  [23, 25],
  [25, 27],
  [24, 26],
  [26, 28],
  [27, 29],
  [29, 31],
  [28, 30],
  [30, 32],
  [15, 17],
  [15, 19],
  [15, 21],
  [16, 18],
  [16, 20],
  [16, 22],
  [0, 2],
  [0, 5],
  [2, 7],
  [5, 8],
] as const;

const COLORS = [
  "#c2f6b0",
  "#80c8fa",
  "#f4bd83",
  "#dfabfa",
  "#f1a0a8",
  "#8ee1d8",
];

export function trackColor(id: number) {
  return COLORS[(id - 1) % COLORS.length]!;
}

export function Overlay({
  tracking,
  width,
  height,
  settings,
  markers,
  noun = "Track",
}: {
  tracking: TrackingFrame;
  width: number;
  height: number;
  settings: OverlaySettings;
  markers?: readonly (ImagePoint & { label: string })[];
  noun?: string;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const draw = useRef<() => void>(() => {});
  useLayoutEffect(() => {
    const canvas = ref.current!;
    const observer = new ResizeObserver(() => draw.current());
    observer.observe(canvas);
    return () => observer.disconnect();
  }, []);

  useLayoutEffect(() => {
    const canvas = ref.current!;
    draw.current = () => {
      const { clientWidth, clientHeight } = canvas;
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const pixelWidth = Math.round(clientWidth * dpr);
      const pixelHeight = Math.round(clientHeight * dpr);
      if (canvas.width !== pixelWidth) canvas.width = pixelWidth;
      if (canvas.height !== pixelHeight) canvas.height = pixelHeight;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, clientWidth, clientHeight);
      if (!width || !height) return;
      const rect = contain(clientWidth, clientHeight, width, height);
      const x = (point: ImagePoint) => rect.x + point.x * rect.width;
      const y = (point: ImagePoint) => rect.y + point.y * rect.height;

      const drawPose = (
        points: readonly Landmark[],
        color: string,
        label: string,
      ) => {
        const minimum = settings.visibility ? 0.2 : 0.55;
        ctx.strokeStyle = color;
        ctx.fillStyle = color;
        ctx.lineWidth = 2;
        ctx.lineCap = "round";
        if (settings.skeleton) {
          for (const [from, to] of JOINTS) {
            const a = points[from];
            const b = points[to];
            if (!visible(a, minimum) || !visible(b, minimum)) continue;
            const weak = !visible(a) || !visible(b);
            ctx.globalAlpha = weak ? 0.5 : 0.98;
            ctx.setLineDash(weak ? [3, 5] : []);
            ctx.beginPath();
            ctx.moveTo(x(a), y(a));
            ctx.lineTo(x(b), y(b));
            ctx.stroke();
          }
          ctx.setLineDash([]);
        }
        if (settings.landmarks) {
          for (const point of points) {
            if (!visible(point, minimum)) continue;
            ctx.globalAlpha = visible(point) ? 1 : 0.48;
            ctx.beginPath();
            ctx.arc(x(point), y(point), visible(point) ? 3 : 2, 0, Math.PI * 2);
            ctx.fill();
          }
        }
        ctx.globalAlpha = 1;
        const reliable = points.filter((point) => visible(point));
        if (!reliable.length) return;
        ctx.font = "600 11px system-ui";
        const labelWidth = ctx.measureText(label).width + 14;
        const px = Math.min(
          rect.x + rect.width - labelWidth,
          Math.min(...reliable.map(x)),
        );
        const py = Math.max(rect.y, Math.min(...reliable.map(y)) - 24);
        ctx.fillStyle = "#111618";
        ctx.beginPath();
        ctx.roundRect(px, py, labelWidth, 19, 4);
        ctx.fill();
        ctx.textBaseline = "middle";
        ctx.fillStyle = color;
        ctx.fillText(label, px + 7, py + 9.5);
      };

      if (settings.skeleton || settings.landmarks) {
        tracking.unassociated.forEach((points) =>
          drawPose(points, "#c0c9c8", "Unassociated"),
        );
        for (const track of tracking.participants) {
          if (track.landmarks)
            drawPose(
              track.landmarks,
              track.identity === "continuous"
                ? trackColor(track.id)
                : "#f4bd83",
              noun +
                " " +
                track.id +
                (track.identity === "continuous" ? "" : " · provisional"),
            );
        }
      }
      for (const point of markers ?? []) {
        ctx.fillStyle = "#111618";
        ctx.strokeStyle = "#f4c68d";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(x(point), y(point), 10, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = "#f4c68d";
        ctx.font = "700 11px system-ui";
        ctx.textBaseline = "middle";
        ctx.textAlign = "center";
        ctx.fillText(point.label, x(point), y(point));
        ctx.textAlign = "start";
      }
    };
    draw.current();
  }, [tracking, width, height, settings, markers, noun]);

  return <canvas aria-hidden="true" className="overlay" ref={ref} />;
}
