import { useCallback, useMemo, useRef, useState } from "react";
import { countryShapes, otherShapes, markerOnly } from "../worldMap";
import { countryMap } from "../data";

const W = 1000;
const H = 500;
const MIN_W = 60;

export interface ViewBox {
  x: number;
  y: number;
  w: number;
}

const FULL: ViewBox = { x: 0, y: 0, w: W };

function clampView(v: ViewBox): ViewBox {
  const w = Math.min(W, Math.max(MIN_W, v.w));
  const h = w / 2;
  return {
    w,
    x: Math.min(W - w, Math.max(0, v.x)),
    y: Math.min(H - h, Math.max(0, v.y)),
  };
}

/** View that frames a bounding box [x0,y0,x1,y1] with padding. */
export function viewForBox(box: [number, number, number, number], pad = 0.6): ViewBox {
  const [x0, y0, x1, y1] = box;
  const bw = Math.max(x1 - x0, 1);
  const bh = Math.max(y1 - y0, 1);
  const w = Math.max(MIN_W * 2, bw * (1 + pad), bh * 2 * (1 + pad));
  const cx = (x0 + x1) / 2;
  const cy = (y0 + y1) / 2;
  return clampView({ x: cx - w / 2, y: cy - w / 4, w });
}

export function viewForCountry(id: string): ViewBox {
  const s = countryShapes.find((c) => c.id === id);
  if (s) return viewForBox(s.box);
  const c = countryMap.get(id);
  if (!c) return FULL;
  const x = ((c.lng + 180) / 360) * W;
  const y = ((90 - c.lat) / 180) * H;
  return viewForBox([x - 5, y - 5, x + 5, y + 5], 6);
}

interface MapViewProps {
  getFill: (id: string) => string;
  onSelectCountry?: (id: string) => void;
  highlightId?: string;
  /** Allow zoom and pan with wheel, drag, pinch-free buttons. */
  interactive?: boolean;
  /** Fixed view (used by the quiz). Ignored when interactive. */
  view?: ViewBox;
  /** Draw country names once zoomed in. */
  showLabels?: boolean;
  /** Hide country names in tooltips/labels so they cannot give the answer away. */
  hideNames?: boolean;
  /** Accessible name of the map. */
  ariaLabel?: string;
}

export function MapView({
  getFill,
  onSelectCountry,
  highlightId,
  interactive = false,
  view: fixedView,
  showLabels = false,
  hideNames = false,
  ariaLabel = "World map",
}: MapViewProps) {
  const [view, setView] = useState<ViewBox>(FULL);
  const svgRef = useRef<SVGSVGElement>(null);
  const drag = useRef<{ px: number; py: number; v: ViewBox; moved: boolean } | null>(null);
  const suppressClick = useRef(false);

  const v = interactive ? view : (fixedView ?? FULL);
  const h = v.w / 2;
  const zoom = W / v.w;

  const unitsPerPx = useCallback(() => {
    const r = svgRef.current?.getBoundingClientRect();
    if (!r || r.width === 0 || r.height === 0) return 1;
    return 1 / Math.min(r.width / v.w, r.height / (v.w / 2));
  }, [v.w]);

  const zoomAt = useCallback((factor: number, fx = 0.5, fy = 0.5) => {
    setView((cur) => {
      const w = Math.min(W, Math.max(MIN_W, cur.w / factor));
      const hh = w / 2;
      const px = cur.x + cur.w * fx;
      const py = cur.y + (cur.w / 2) * fy;
      return clampView({ w, x: px - w * fx, y: py - hh * fy });
    });
  }, []);

  const onWheel = (e: React.WheelEvent) => {
    if (!interactive) return;
    const r = svgRef.current?.getBoundingClientRect();
    if (!r) return;
    const fx = (e.clientX - r.left) / r.width;
    const fy = (e.clientY - r.top) / r.height;
    zoomAt(e.deltaY < 0 ? 1.25 : 0.8, fx, fy);
  };

  const onPointerDown = (e: React.PointerEvent) => {
    if (!interactive) return;
    drag.current = { px: e.clientX, py: e.clientY, v, moved: false };
  };
  const onPointerMove = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    const dx = e.clientX - d.px;
    const dy = e.clientY - d.py;
    if (!d.moved && Math.hypot(dx, dy) < 5) return;
    d.moved = true;
    const k = unitsPerPx();
    setView(clampView({ w: d.v.w, x: d.v.x - dx * k, y: d.v.y - dy * k }));
  };
  const endDrag = () => {
    if (drag.current?.moved) {
      suppressClick.current = true;
      setTimeout(() => (suppressClick.current = false), 0);
    }
    drag.current = null;
  };

  const select = (id: string) => {
    if (suppressClick.current) return;
    onSelectCountry?.(id);
  };

  const onKey = (e: React.KeyboardEvent, id: string) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      onSelectCountry?.(id);
    }
  };

  const markers = useMemo(
    () =>
      markerOnly
        .map((id) => countryMap.get(id))
        .filter((c): c is NonNullable<typeof c> => !!c)
        .map((c) => ({ id: c.id, x: ((c.lng + 180) / 360) * W, y: ((90 - c.lat) / 180) * H })),
    [],
  );

  const labelSize = Math.max(2.2, v.w / 100);
  const clickable = !!onSelectCountry;

  return (
    <div className="relative w-full h-full">
      <svg
        ref={svgRef}
        viewBox={`${v.x} ${v.y} ${v.w} ${h}`}
        className={`w-full h-full select-none ${interactive ? "touch-none cursor-grab active:cursor-grabbing" : ""}`}
        role="group"
        aria-label={ariaLabel}
        onWheel={onWheel}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endDrag}
        onPointerLeave={endDrag}
      >
        <rect x="0" y="0" width={W} height={H} fill="var(--color-ocean)" />

        {otherShapes.map((o) => (
          <path key={o.name} d={o.d} className="map-other">
            {!hideNames && <title>{o.name}</title>}
          </path>
        ))}

        {countryShapes.map((s) => {
          const c = countryMap.get(s.id);
          const isHi = highlightId === s.id;
          return (
            <path
              key={s.id}
              d={s.d}
              fill={getFill(s.id)}
              className={`map-country${isHi ? " selected" : ""}${clickable ? " clickable" : ""}`}
              {...(clickable
                ? {
                    role: "button",
                    tabIndex: 0,
                    "aria-label": c?.name ?? s.id,
                    onClick: () => select(s.id),
                    onKeyDown: (e: React.KeyboardEvent) => onKey(e, s.id),
                  }
                : {})}
            >
              {!hideNames && <title>{c?.name ?? s.id}</title>}
            </path>
          );
        })}

        {markers.map((m) => {
          const isHi = highlightId === m.id;
          return (
            <circle
              key={m.id}
              cx={m.x}
              cy={m.y}
              r={isHi ? Math.max(2.5, v.w / 120) : 2.2}
              fill={getFill(m.id)}
              className={`map-country${isHi ? " selected" : ""}${clickable ? " clickable" : ""}`}
              {...(clickable
                ? {
                    role: "button",
                    tabIndex: 0,
                    "aria-label": countryMap.get(m.id)?.name ?? m.id,
                    onClick: () => select(m.id),
                    onKeyDown: (e: React.KeyboardEvent) => onKey(e, m.id),
                  }
                : {})}
            >
              {!hideNames && <title>{countryMap.get(m.id)?.name}</title>}
            </circle>
          );
        })}

        {showLabels &&
          zoom >= 2 &&
          [...countryShapes.map((s) => ({ id: s.id, x: (s.box[0] + s.box[2]) / 2, y: (s.box[1] + s.box[3]) / 2 })), ...markers].map(
            (l) => {
              if (l.x < v.x || l.x > v.x + v.w || l.y < v.y || l.y > v.y + h) return null;
              return (
                <text
                  key={l.id + "-l"}
                  x={l.x}
                  y={l.y}
                  textAnchor="middle"
                  dominantBaseline="central"
                  fontSize={labelSize}
                  className="map-label"
                >
                  {countryMap.get(l.id)?.name}
                </text>
              );
            },
          )}
      </svg>

      {interactive && (
        <div className="absolute right-3 bottom-3 flex flex-col gap-1">
          <button
            aria-label="Zoom in"
            onClick={() => zoomAt(1.5)}
            className="w-9 h-9 rounded-[var(--radius-btn)] bg-[var(--color-paper)] border border-[var(--color-line)] shadow text-lg font-bold hover:bg-[var(--color-active)]"
          >
            +
          </button>
          <button
            aria-label="Zoom out"
            onClick={() => zoomAt(1 / 1.5)}
            className="w-9 h-9 rounded-[var(--radius-btn)] bg-[var(--color-paper)] border border-[var(--color-line)] shadow text-lg font-bold hover:bg-[var(--color-active)]"
          >
            &minus;
          </button>
          <button
            aria-label="Reset view"
            onClick={() => setView(FULL)}
            disabled={view.w === W}
            className="w-9 h-9 rounded-[var(--radius-btn)] bg-[var(--color-paper)] border border-[var(--color-line)] shadow text-xs font-bold hover:bg-[var(--color-active)] disabled:opacity-40"
          >
            1:1
          </button>
        </div>
      )}
    </div>
  );
}
