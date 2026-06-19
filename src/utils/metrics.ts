/**
 * Minimal dependency-free Prometheus metrics registry.
 *
 * Exposes a counter (http_requests_total), a latency histogram
 * (http_request_duration_seconds) and arbitrary gauges, rendered in the
 * Prometheus text exposition format for scraping at GET /metrics. Swap for
 * prom-client if you later need exemplars, summaries, or default process
 * metrics — the call sites (recordRequest / setGauge) stay the same.
 */

const HISTOGRAM_BUCKETS = [0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5, 10];

interface HistogramSeries {
  bucketCounts: number[]; // cumulative-at-render; stored as per-bucket here
  sum: number;
  count: number;
}

// Keyed by serialized label set.
const requestCounter = new Map<string, number>();
const durationHistogram = new Map<string, HistogramSeries>();
const gauges = new Map<string, number>();

function escapeLabel(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, '\\n');
}

function labelKey(labels: Record<string, string>): string {
  return Object.keys(labels)
    .sort()
    .map((k) => `${k}="${escapeLabel(labels[k])}"`)
    .join(',');
}

/** Record one completed HTTP request: bumps the counter and observes latency. */
export function recordRequest(
  method: string,
  route: string,
  statusCode: number,
  durationSeconds: number
): void {
  const counterLabels = labelKey({ method, route, status: String(statusCode) });
  requestCounter.set(counterLabels, (requestCounter.get(counterLabels) || 0) + 1);

  const histoLabels = labelKey({ method, route });
  let series = durationHistogram.get(histoLabels);
  if (!series) {
    series = { bucketCounts: new Array(HISTOGRAM_BUCKETS.length).fill(0), sum: 0, count: 0 };
    durationHistogram.set(histoLabels, series);
  }
  series.sum += durationSeconds;
  series.count += 1;
  // Increment only the smallest bucket the observation falls into; render()
  // cumulates these into the standard Prometheus le="x" cumulative counts.
  // Observations larger than the last finite bucket land only in +Inf.
  for (let i = 0; i < HISTOGRAM_BUCKETS.length; i++) {
    if (durationSeconds <= HISTOGRAM_BUCKETS[i]) {
      series.bucketCounts[i] += 1;
      break;
    }
  }
}

/** Set a named gauge (optionally with labels), e.g. audit queue depth. */
export function setGauge(name: string, value: number, labels: Record<string, string> = {}): void {
  const key = Object.keys(labels).length ? `${name}{${labelKey(labels)}}` : name;
  gauges.set(key, value);
}

/** Render the full registry in Prometheus text exposition format. */
export function renderMetrics(): string {
  const lines: string[] = [];

  lines.push('# HELP http_requests_total Total HTTP requests handled.');
  lines.push('# TYPE http_requests_total counter');
  for (const [labels, value] of requestCounter) {
    lines.push(`http_requests_total{${labels}} ${value}`);
  }

  lines.push('# HELP http_request_duration_seconds HTTP request latency in seconds.');
  lines.push('# TYPE http_request_duration_seconds histogram');
  for (const [labels, series] of durationHistogram) {
    let cumulative = 0;
    for (let i = 0; i < HISTOGRAM_BUCKETS.length; i++) {
      cumulative += series.bucketCounts[i];
      lines.push(`http_request_duration_seconds_bucket{${labels},le="${HISTOGRAM_BUCKETS[i]}"} ${cumulative}`);
    }
    lines.push(`http_request_duration_seconds_bucket{${labels},le="+Inf"} ${series.count}`);
    lines.push(`http_request_duration_seconds_sum{${labels}} ${series.sum}`);
    lines.push(`http_request_duration_seconds_count{${labels}} ${series.count}`);
  }

  for (const [key, value] of gauges) {
    const base = key.includes('{') ? key.slice(0, key.indexOf('{')) : key;
    lines.push(`# TYPE ${base} gauge`);
    lines.push(`${key} ${value}`);
  }

  return lines.join('\n') + '\n';
}

export const METRICS_CONTENT_TYPE = 'text/plain; version=0.0.4; charset=utf-8';
