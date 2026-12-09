import van from '../vendor/van.js';
import { t } from '../lib/i18n.js';

const { div, span } = van.tags;
const SVG_NS = 'http://www.w3.org/2000/svg';

/**
 * @param {string} tag
 * @param {Record<string, string | number>} attrs
 * @returns {SVGElement}
 */
function svgEl(tag, attrs) {
  const node = document.createElementNS(SVG_NS, tag);
  for (const [key, value] of Object.entries(attrs)) {
    node.setAttribute(key, String(value));
  }
  return node;
}

/**
 * @typedef {object} ChartSeries
 * @property {string} label
 * @property {number[]} values
 * @property {string} [variant]
 * @property {(value: number) => string} [format]
 */

/**
 * A compact, dependency-free SVG line chart. Values are normalised together so
 * two series (for example RX and TX) share one scale.
 *
 * Pass `series` as a function when the data lives in VanJS state so the chart
 * redraws on every refresh.
 *
 * @param {{ series: ChartSeries[] | (() => ChartSeries[]), height?: number, max?: number }} props
 * @returns {HTMLElement}
 */
export function lineChart(props) {
  const height = props.height ?? 132;
  const width = 640;
  const pad = 8;

  /** @returns {ChartSeries[]} */
  const readSeries = () =>
    typeof props.series === 'function' ? props.series() : props.series;

  /** @param {ChartSeries[]} series @returns {HTMLElement} */
  function render(series) {
    const all = series.flatMap((item) => item.values);
    const peak = all.length ? Math.max(...all) : 0;
    const max = props.max && props.max > 0 ? props.max : peak > 0 ? peak * 1.15 : 1;

    if (!all.length) {
      return div({ class: 'chart-empty' }, t('chart.noData'));
    }

    const svg = svgEl('svg', {
      viewBox: `0 0 ${width} ${height}`,
      class: 'chart-svg',
      preserveAspectRatio: 'none',
      role: 'img',
      'aria-label': series.map((item) => item.label).join(', '),
    });

    // Horizontal guide lines.
    for (const ratio of [0.25, 0.5, 0.75]) {
      svg.appendChild(
        svgEl('line', {
          x1: pad,
          y1: height * ratio,
          x2: width - pad,
          y2: height * ratio,
          class: 'chart-grid',
        }),
      );
    }

    series.forEach((item, seriesIndex) => {
      const values = item.values;
      if (!values.length) return;

      const usable = width - pad * 2;
      const step = values.length > 1 ? usable / (values.length - 1) : usable;
      const points = values.map((value, index) => {
        const x = pad + (values.length > 1 ? index * step : usable / 2);
        const y = height - pad - Math.max(0, Math.min(1, value / max)) * (height - pad * 2);
        return { x, y };
      });

      if (seriesIndex === 0) {
        const area = points
          .map((point, index) => `${index === 0 ? 'M' : 'L'}${point.x.toFixed(1)} ${point.y.toFixed(1)}`)
          .join(' ');
        svg.appendChild(
          svgEl('path', {
            d: `${area} L${points[points.length - 1].x.toFixed(1)} ${height - pad} L${points[0].x.toFixed(1)} ${height - pad} Z`,
            class: `chart-area ${item.variant ?? ''}`,
          }),
        );
      }

      const line = points
        .map((point, index) => `${index === 0 ? 'M' : 'L'}${point.x.toFixed(1)} ${point.y.toFixed(1)}`)
        .join(' ');
      svg.appendChild(
        svgEl('path', {
          d: line,
          class: `chart-line ${item.variant ?? ''}`,
        }),
      );

      const last = points[points.length - 1];
      svg.appendChild(
        svgEl('circle', {
          cx: last.x,
          cy: last.y,
          r: 3,
          class: `chart-dot ${item.variant ?? ''}`,
        }),
      );
    });

    return svg;
  }

  return div(
    { class: 'chart' },
    div(
      { class: 'chart-body', style: `height:${height}px` },
      () => render(readSeries()),
    ),
    () => {
      const series = readSeries();
      return div(
        { class: 'chart-legend' },
        ...series.map((item) => {
          const latest = item.values.length ? item.values[item.values.length - 1] : 0;
          const format = item.format ?? ((value) => String(value));
          return span(
            { class: 'chart-key' },
            span({ class: `chart-swatch ${item.variant ?? ''}` }),
            item.label,
            span({ class: 'chart-latest mono' }, format(latest)),
          );
        }),
      );
    },
  );
}
