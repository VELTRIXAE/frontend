"use client";

import { useEffect, useId, useRef, useState } from "react";

export type ChartPoint = { timestamp: number; value: number | null };
type Props = {
  title: string; unit: string; points: ChartPoint[]; bucketMs: number;
  kind: "bar" | "line"; description?: string; gaps?: { from: number; to: number }[];
  /** A line that stays far from zero is easier to read without a zero baseline. */
  fromZero?: boolean;
};

const DAY = 86_400_000;
const height = 230;
const inset = { top: 14, right: 14, bottom: 28, left: 54 };

export function formatAmount(value: number): string {
  const size = Math.abs(value);
  if (size >= 100_000) return new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 }).format(value);
  return new Intl.NumberFormat("en", size >= 100 ? { maximumFractionDigits: 0 } : size >= 1 ? { maximumFractionDigits: 2 } : { maximumSignificantDigits: 3 }).format(value);
}

/** Daily intervals follow UTC days; shorter ones are shown in the reader's time zone. */
export function formatInterval(timestamp: number, bucketMs: number): string {
  const date = new Date(timestamp);
  if (bucketMs >= DAY) return `${date.toLocaleDateString("en", { day: "numeric", month: "short", timeZone: "UTC" })} (UTC)`;
  const time = (value: Date) => value.toLocaleTimeString("en", { hour: "2-digit", minute: "2-digit", hour12: false });
  return `${date.toLocaleDateString("en", { day: "numeric", month: "short" })}, ${time(date)} to ${time(new Date(timestamp + bucketMs))}`;
}

function axisLabel(timestamp: number, bucketMs: number, spanMs: number) {
  const date = new Date(timestamp);
  if (spanMs <= 2 * DAY) return date.toLocaleTimeString("en", { hour: "2-digit", minute: "2-digit", hour12: false });
  return date.toLocaleDateString("en", { day: "numeric", month: "short", ...(bucketMs >= DAY ? { timeZone: "UTC" } : {}) });
}

export function niceTicks(low: number, high: number, count = 4): number[] {
  if (!(high > low)) return low === 0 ? [0, 1] : [low - Math.abs(low) * 0.1, low, low + Math.abs(low) * 0.1];
  const rough = (high - low) / count;
  const power = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 2.5, 5, 10].map((factor) => factor * power).find((candidate) => candidate >= rough) ?? 10 * power;
  const ticks: number[] = [];
  for (let tick = Math.floor(low / step) * step; ticks.length < 12; tick += step) {
    ticks.push(Number(tick.toPrecision(12)));
    if (tick >= high - step * 1e-9) break;
  }
  return ticks;
}

export function SeriesChart({ title, unit, points, bucketMs, kind, description, gaps = [], fromZero = kind === "bar" }: Props) {
  const frame = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(560);
  const [active, setActive] = useState<number>();
  const id = useId();

  useEffect(() => {
    const element = frame.current;
    if (!element || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(([entry]) => setWidth(Math.max(240, Math.round(entry.contentRect.width))));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const known = points.flatMap((point) => point.value === null ? [] : [point.value]);
  if (known.length === 0) return <p className="chart-empty">Nothing is recorded for this period.</p>;

  const ticks = niceTicks(fromZero ? 0 : Math.min(...known), Math.max(...known, fromZero ? 0 : -Infinity));
  const low = ticks[0];
  const high = ticks[ticks.length - 1];
  const plotWidth = width - inset.left - inset.right;
  const plotHeight = height - inset.top - inset.bottom;
  const band = plotWidth / points.length;
  const x = (index: number) => inset.left + band * (index + 0.5);
  const y = (value: number) => inset.top + plotHeight * (1 - (value - low) / (high - low));
  const barWidth = Math.max(2, Math.min(26, band - 2));

  const segments: number[][] = [];
  points.forEach((point, index) => {
    if (point.value === null) return;
    if (index > 0 && points[index - 1].value !== null && segments.length) segments[segments.length - 1].push(index);
    else segments.push([index]);
  });
  const labelEvery = Math.max(1, Math.ceil(points.length / Math.max(2, Math.floor(plotWidth / 86))));
  const missing = gaps.map((gap) => {
    const inside = points.flatMap((point, index) => point.timestamp >= gap.from && point.timestamp < gap.to ? [index] : []);
    return inside.length ? { from: inset.left + band * inside[0], to: inset.left + band * (inside[inside.length - 1] + 1) } : undefined;
  }).filter((gap) => gap !== undefined);
  const focused = active === undefined ? undefined : points[active];
  const lastKnown = points.findLastIndex((point) => point.value !== null);

  return <figure className="series-chart" aria-labelledby={`${id}-title`}>
    <figcaption><h3 id={`${id}-title`}>{title}</h3><span>{unit}</span></figcaption>
    <div className="chart-frame" ref={frame}>
      <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} aria-hidden="true"
        onPointerMove={(event) => {
          const box = event.currentTarget.getBoundingClientRect();
          const index = Math.floor((event.clientX - box.left - inset.left) / band);
          setActive(index >= 0 && index < points.length ? index : undefined);
        }}
        onPointerLeave={() => setActive(undefined)}>
        <defs><pattern id={`${id}-gap`} width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><path d="M0 0V7" className="chart-hatch" /></pattern></defs>
        {ticks.map((tick) => <g key={tick}>
          <path d={`M${inset.left} ${y(tick)}H${width - inset.right}`} className="chart-grid" />
          <text x={inset.left - 9} y={y(tick) + 4} textAnchor="end">{formatAmount(tick)}</text>
        </g>)}
        {missing.map((gap) => <g key={gap.from}>
          <rect x={gap.from} y={inset.top} width={gap.to - gap.from} height={plotHeight} fill={`url(#${id}-gap)`} />
          {gap.to - gap.from > 110 && <text x={(gap.from + gap.to) / 2} y={inset.top + plotHeight / 2} textAnchor="middle" className="chart-gap-label">No longer kept</text>}
        </g>)}
        {active !== undefined && <rect x={x(active) - band / 2} y={inset.top} width={band} height={plotHeight} className="chart-hover" />}
        {kind === "bar" ? points.map((point, index) => {
          if (point.value === null || point.value === 0) return null;
          const top = y(point.value);
          const tall = Math.max(1.5, y(low) - top);
          const round = Math.min(4, barWidth / 2, tall);
          const left = x(index) - barWidth / 2;
          return <path key={point.timestamp} className="chart-bar" d={`M${left} ${y(low)}v${-(tall - round)}q0 ${-round} ${round} ${-round}h${barWidth - 2 * round}q${round} 0 ${round} ${round}v${tall - round}z`} />;
        }) : <>
          {segments.map((segment) => <path key={segment[0]} className="chart-line" d={segment.map((index, step) => `${step ? "L" : "M"}${x(index).toFixed(1)} ${y(points[index].value!).toFixed(1)}`).join("")} />)}
          {[...segments.filter((segment) => segment.length === 1).map((segment) => segment[0]), active !== undefined && focused?.value !== null ? active : lastKnown]
            .map((index, order) => <circle key={`${index}-${order}`} className="chart-dot" cx={x(index)} cy={y(points[index].value!)} r="4.5" />)}
        </>}
        {points.map((point, index) => index % labelEvery === 0 && x(index) < width - 24 &&
          <text key={point.timestamp} x={x(index)} y={height - 8} textAnchor="middle">{axisLabel(point.timestamp, bucketMs, points.length * bucketMs)}</text>)}
      </svg>
      {focused && active !== undefined && <div className="chart-tip" style={{ left: `clamp(0px, ${x(active) - 95}px, ${Math.max(0, width - 190)}px)` }}>
        <span>{formatInterval(focused.timestamp, bucketMs)}</span>
        <b>{focused.value === null ? "Not recorded" : `${formatAmount(focused.value)} ${unit}`}</b>
      </div>}
    </div>
    {description && <p>{description}</p>}
    <details>
      <summary>Show {title.toLowerCase()} as a table</summary>
      <div className="chart-table" role="region" aria-label={`${title} table`} tabIndex={0}><table>
        <thead><tr><th scope="col">Period</th><th scope="col">{unit}</th></tr></thead>
        <tbody>{points.map((point) => <tr key={point.timestamp}><th scope="row">{formatInterval(point.timestamp, bucketMs)}</th><td>{point.value === null ? "Not recorded" : point.value.toLocaleString("en", { maximumFractionDigits: 7 })}</td></tr>)}</tbody>
      </table></div>
    </details>
  </figure>;
}
