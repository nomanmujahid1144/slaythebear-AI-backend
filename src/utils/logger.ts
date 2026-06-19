/**
 * Minimal dependency-free structured logger (JSON lines).
 *
 * Emits one JSON object per line — directly ingestible by ELK / Loki / Datadog —
 * with a level, ISO timestamp, message, and arbitrary structured fields. Use
 * logger.child({ requestId }) to bind context (e.g. a request id) that is
 * attached to every subsequent line.
 *
 * Level is controlled by the LOG_LEVEL env var (debug|info|warn|error),
 * defaulting to 'info'. This is intentionally tiny; swap for pino later if
 * richer features (redaction, transports, sampling) are needed.
 */
type Level = 'debug' | 'info' | 'warn' | 'error';

const LEVELS: Record<Level, number> = { debug: 10, info: 20, warn: 30, error: 40 };

const configured = (process.env.LOG_LEVEL || '').toLowerCase() as Level;
const threshold = LEVELS[configured] ?? LEVELS.info;

type Meta = Record<string, unknown>;

function emit(level: Level, msg: string, bindings: Meta, meta?: Meta): void {
  if (LEVELS[level] < threshold) return;
  const record = {
    level,
    time: new Date().toISOString(),
    msg,
    ...bindings,
    ...(meta || {}),
  };
  const line = JSON.stringify(record);
  // Errors to stderr, everything else to stdout — standard 12-factor streams.
  if (level === 'error') {
    process.stderr.write(line + '\n');
  } else {
    process.stdout.write(line + '\n');
  }
}

export interface Logger {
  debug: (msg: string, meta?: Meta) => void;
  info: (msg: string, meta?: Meta) => void;
  warn: (msg: string, meta?: Meta) => void;
  error: (msg: string, meta?: Meta) => void;
  child: (bindings: Meta) => Logger;
}

function build(bindings: Meta): Logger {
  return {
    debug: (msg, meta) => emit('debug', msg, bindings, meta),
    info: (msg, meta) => emit('info', msg, bindings, meta),
    warn: (msg, meta) => emit('warn', msg, bindings, meta),
    error: (msg, meta) => emit('error', msg, bindings, meta),
    child: (extra) => build({ ...bindings, ...extra }),
  };
}

export const logger: Logger = build({});

export default logger;
