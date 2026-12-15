import { useEffect, useMemo, useRef, useState, type PointerEvent } from 'react';
import { formatUtc, formatUtcTime, metric } from '@/lib/format';
import type { LatencyPoint } from '@/types';

const HEIGHT = 190;
const PAD = { top: 14, right: 16, bottom: 26, left: 44 };

/** Máximo "redondo" para el eje Y y sus marcas (0, 25, 50…). */
function niceScale(max: number) {
  const value = Math.max(max, 10); // sin respuestas el eje no baja de 10 ms (evita marcas 0,25 ms)
  const raw = value / 4;
  const magnitude = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map(f => f * magnitude).find(s => s >= raw) ?? raw;
  const top = Math.ceil(value / step) * step;
  return { top, ticks: Array.from({ length: Math.round(top / step) + 1 }, (_, i) => i * step) };
}

/**
 * Latencia media por chequeo (una serie, sin leyenda) con:
 * - franjas de "sin respuesta" (color de estado crítico + texto en la clave y el tooltip),
 * - línea de umbral de latencia (discontinua, en tinta secundaria, con nombre y valor),
 * - cruz y tooltip al pasar el cursor, y tabla de datos accesible.
 */
export function LatencyChart({ points, thresholdMs }: { points: LatencyPoint[]; thresholdMs: number }) {
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(640);
  const [hover, setHover] = useState<number | null>(null);

  useEffect(() => {
    const element = box.current;
    if (!element) return;
    const observer = new ResizeObserver(([entry]) => setWidth(Math.max(280, entry.contentRect.width)));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const geometry = useMemo(() => {
    const times = points.map(point => new Date(point.at).getTime());
    const t0 = times[0] ?? 0; const t1 = times[times.length - 1] ?? 1;
    const span = Math.max(t1 - t0, 60_000);
    const maxLatency = Math.max(0, ...points.map(point => point.latencyMs ?? 0));
    // El umbral entra en la escala solo si los datos se le acercan; si no, aplastaría la serie.
    const { top, ticks } = niceScale(maxLatency > thresholdMs * 0.6 ? Math.max(maxLatency, thresholdMs) * 1.1 : maxLatency * 1.15);
    const plotW = width - PAD.left - PAD.right; const plotH = HEIGHT - PAD.top - PAD.bottom;
    const x = (time: number) => PAD.left + ((time - t0) / span) * plotW;
    const y = (value: number) => PAD.top + plotH - (value / top) * plotH;
    // Segmentos de línea: se cortan donde no hubo respuesta.
    const segments: string[][] = [];
    let current: string[] = [];
    points.forEach((point, index) => {
      if (point.latencyMs === null) { if (current.length) segments.push(current); current = []; return; }
      current.push(`${x(times[index]).toFixed(1)},${y(point.latencyMs).toFixed(1)}`);
    });
    if (current.length) segments.push(current);
    // Franjas "sin respuesta": cada chequeo caído ocupa hasta la mitad del camino a sus vecinos;
    // los caídos consecutivos se unen en una sola franja.
    const edge = (index: number, side: -1 | 1) => {
      const neighbor = times[index + side];
      if (neighbor === undefined) return side === -1 ? PAD.left : x(times[index]);
      return (x(times[index]) + x(neighbor)) / 2;
    };
    const bands: { x: number; w: number }[] = [];
    points.forEach((point, index) => {
      if (!point.down) return;
      const left = edge(index, -1); const right = Math.max(edge(index, 1), left + 3);
      const last = bands[bands.length - 1];
      if (last && points[index - 1]?.down) last.w = right - last.x;
      else bands.push({ x: left, w: right - left });
    });
    return { times, x, y, top, ticks, plotW, plotH, segments, bands, showThreshold: thresholdMs <= top, t0, span };
  }, [points, thresholdMs, width]);

  if (points.length === 0) return <p className="muted small">Aún no hay mediciones en este periodo.</p>;
  const { x, y, ticks, plotH, segments, bands, showThreshold, times, t0, span } = geometry;
  const baseline = PAD.top + plotH;

  function move(event: PointerEvent<SVGRectElement>) {
    const rect = event.currentTarget.getBoundingClientRect();
    const px = event.clientX - rect.left + PAD.left;
    let best = 0;
    times.forEach((time, index) => { if (Math.abs(x(time) - px) < Math.abs(x(times[best]) - px)) best = index; });
    setHover(best);
  }

  const active = hover !== null ? points[hover] : null;
  const activeX = hover !== null ? x(times[hover]) : 0;
  // Marcas del eje X: hora 24 h; con segundos si el periodo es corto; días si pasa de 2 días.
  const tickFormat: Intl.DateTimeFormatOptions = span > 2 * 86_400_000 ? { day: 'numeric', month: 'short' }
    : span < 10 * 60_000 ? { hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' }
    : { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' };
  const xTicks = [t0, t0 + span / 2, t0 + span]
    .map(time => ({ time, label: new Date(time).toLocaleString('es-EC', tickFormat) }))
    .filter((tick, index, all) => all.findIndex(other => other.label === tick.label) === index);

  return <div className="latency-chart" ref={box}>
    <div className="chart-key" aria-hidden="true">
      <span><i className="key-line" />Latencia media por chequeo (ms)</span>
      {bands.length > 0 && <span><i className="key-band" />Sin respuesta</span>}
    </div>
    <svg width={width} height={HEIGHT} role="img" aria-label={`Latencia de ${points.length} chequeos entre ${formatUtc(points[0].at)} y ${formatUtc(points[points.length - 1].at)}. Detalle en la tabla de datos.`}>
      {ticks.map(tick => <g key={tick}>
        <line className="chart-grid" x1={PAD.left} x2={width - PAD.right} y1={y(tick)} y2={y(tick)} />
        <text className="chart-axis" x={PAD.left - 8} y={y(tick) + 4} textAnchor="end">{tick}</text>
      </g>)}
      {xTicks.map(tick => <text key={tick.time} className="chart-axis" x={x(tick.time)} y={HEIGHT - 6}
        textAnchor={tick.time === t0 ? 'start' : tick.time === t0 + span ? 'end' : 'middle'}>{tick.label}</text>)}
      {bands.map((band, index) => <rect key={index} className="chart-down" x={band.x} y={PAD.top} width={band.w} height={plotH} />)}
      {segments.map((segment, index) => <g key={index}>
        {segment.length > 1 && <polygon className="chart-area" points={`${segment[0].split(',')[0]},${baseline} ${segment.join(' ')} ${segment[segment.length - 1].split(',')[0]},${baseline}`} />}
        {segment.length > 1 ? <polyline className="chart-line" points={segment.join(' ')} /> : <circle className="chart-dot" cx={segment[0].split(',')[0]} cy={segment[0].split(',')[1]} r={4} />}
      </g>)}
      {showThreshold && <g>
        <line className="chart-threshold" x1={PAD.left} x2={width - PAD.right} y1={y(thresholdMs)} y2={y(thresholdMs)} />
        <text className="chart-axis chart-threshold-label" x={width - PAD.right} y={y(thresholdMs) - 5} textAnchor="end">Umbral {thresholdMs} ms</text>
      </g>}
      {active && <g pointerEvents="none">
        <line className="chart-crosshair" x1={activeX} x2={activeX} y1={PAD.top} y2={baseline} />
        {active.latencyMs !== null && <circle className="chart-dot" cx={activeX} cy={y(active.latencyMs)} r={4.5} />}
      </g>}
      <rect x={PAD.left} y={PAD.top} width={Math.max(0, width - PAD.left - PAD.right)} height={plotH} fill="transparent"
        onPointerMove={move} onPointerLeave={() => setHover(null)} />
    </svg>
    {active && <div className="chart-tooltip" role="status"
      style={activeX > width - 190 ? { right: width - activeX + 12 } : { left: activeX + 12 }}>
      <strong>{formatUtcTime(active.at)}</strong>
      {active.down && <span className="tooltip-down">Sin respuesta</span>}
      <span>Latencia <b>{metric(active.latencyMs, 'ms')}</b></span>
      <span>Pérdida <b>{metric(active.lossPct, '%', 0)}</b></span>
    </div>}
    <details className="chart-table">
      <summary>Ver datos</summary>
      <div className="chart-table-scroll">
        <table>
          <thead><tr><th>Hora</th><th className="right">Latencia</th><th className="right">Pérdida</th><th>Estado</th></tr></thead>
          <tbody>{[...points].reverse().map(point => <tr key={point.at}>
            <td>{formatUtc(point.at)}</td><td className="right">{metric(point.latencyMs, 'ms')}</td>
            <td className="right">{metric(point.lossPct, '%', 0)}</td><td>{point.down ? 'Sin respuesta' : 'Respondió'}</td>
          </tr>)}</tbody>
        </table>
      </div>
    </details>
  </div>;
}
