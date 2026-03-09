/**
 * Dev-only structured logger for the search pipeline.
 * Logs appear directly in the Metro/Expo terminal (VS Code integrated terminal).
 * Everything is a no-op when __DEV__ is false.
 */

// ─── Types ───────────────────────────────────────────────────────────────────

type PipelineStage =
  | 'handleSearch'
  | 'handleResultTap'
  | 'oneHitSearchAI'
  | 'smartSearchAI'
  | 'smartVariantsAI'
  | 'callGemini'
  | 'searchFood'
  | 'searchVariants'
  | 'instantSearch'
  | 'analyzeLabel'
  | 'barcodeLookup';

type LogLevel = 'info' | 'warn' | 'error';

interface LogEntry {
  ts: string;
  stage: PipelineStage;
  level: LogLevel;
  message: string;
  durationMs?: number;
  data?: Record<string, unknown>;
}

interface PipelineSession {
  id: string;
  query: string;
  startedAt: number;
  entries: LogEntry[];
  outcome?: 'success' | 'fallback' | 'error' | 'empty';
}

interface StepHandle {
  (data?: Record<string, unknown>): void;
  error: (err: unknown, data?: Record<string, unknown>) => void;
}

// ─── No-ops for production ───────────────────────────────────────────────────

const NOOP = () => {};
const NOOP_STEP: StepHandle = Object.assign(NOOP as (data?: Record<string, unknown>) => void, {
  error: NOOP as (err: unknown, data?: Record<string, unknown>) => void,
});

// ─── Formatting ──────────────────────────────────────────────────────────────

const LEVEL_ICONS: Record<LogLevel, string> = { info: 'OK', warn: '!!', error: 'XX' };
const pad  = (s: string, len: number) => s.padEnd(len);
const rpad = (s: string, len: number) => s.padStart(len);

const isComplex = (v: unknown): boolean =>
  Array.isArray(v) || (typeof v === 'object' && v !== null);

const INDENT = '       '; // 7 spaces

const formatEntry = (e: LogEntry): string => {
  const icon   = `[${LEVEL_ICONS[e.level]}]`;
  const stage  = pad(e.stage, 20);
  const msg    = pad(e.message.slice(0, 44), 44);
  const dur    = e.durationMs != null ? rpad(`${e.durationMs}ms`, 8) : pad('', 8);
  const header = `  ${icon} ${stage} ${msg} ${dur}`;

  if (!e.data) return header;

  const simpleParts: string[] = [];
  const complexParts: string[] = [];

  for (const [k, v] of Object.entries(e.data)) {
    if (isComplex(v)) {
      complexParts.push(`${INDENT}${k}: ${JSON.stringify(v)}`);
    } else {
      simpleParts.push(`${k}=${v}`);
    }
  }

  const inlineStr = simpleParts.length > 0 ? `  ${simpleParts.join(', ')}` : '';
  return [header + inlineStr, ...complexParts].join('\n');
};

const BAR  = '━'.repeat(60);
const THIN = '─'.repeat(60);

// ─── Implementation ──────────────────────────────────────────────────────────

const MAX_SESSIONS = 50;
let _counter = 0;
let _activeSessionId: string | null = null;
const _sessions = new Map<string, PipelineSession>();

const createEntry = (
  stage: PipelineStage,
  level: LogLevel,
  message: string,
  data?: Record<string, unknown>,
  durationMs?: number,
): LogEntry => ({ ts: new Date().toISOString(), stage, level, message, durationMs, data });

const addEntry = (sessionId: string, entry: LogEntry) => {
  const session = _sessions.get(sessionId);
  if (session) session.entries.push(entry);
  console.log(formatEntry(entry));
};

const evictOldest = () => {
  if (_sessions.size >= MAX_SESSIONS) {
    const oldest = _sessions.keys().next().value;
    if (oldest) _sessions.delete(oldest);
  }
};

// ─── Public API ──────────────────────────────────────────────────────────────

const _startSession = (query: string): string => {
  evictOldest();
  const id = `s-${Date.now()}-${++_counter}`;
  _activeSessionId = id;
  _sessions.set(id, { id, query, startedAt: Date.now(), entries: [] });

  console.log(`\n${BAR}`);
  console.log(`[SearchLog] START "${query}"`);
  console.log(BAR);

  return id;
};

const _autoStep = (
  stage: PipelineStage,
  message: string,
  data?: Record<string, unknown>,
): StepHandle => {
  const sid = _activeSessionId;
  if (!sid || !_sessions.has(sid)) return NOOP_STEP;

  const start = Date.now();

  const done = (resultData?: Record<string, unknown>) => {
    const durationMs = Date.now() - start;
    addEntry(sid, createEntry(stage, 'info', message, { ...data, ...resultData }, durationMs));
  };

  done.error = (err: unknown, errorData?: Record<string, unknown>) => {
    const durationMs = Date.now() - start;
    const errMsg = err instanceof Error ? err.message : String(err);
    addEntry(sid, createEntry(stage, 'error', message, { ...data, ...errorData, error: errMsg }, durationMs));
  };

  return done;
};

const _info = (stage: PipelineStage, message: string, data?: Record<string, unknown>) => {
  const sid = _activeSessionId;
  if (sid) addEntry(sid, createEntry(stage, 'info', message, data));
};

const _warn = (stage: PipelineStage, message: string, data?: Record<string, unknown>) => {
  const sid = _activeSessionId;
  if (sid) addEntry(sid, createEntry(stage, 'warn', message, data));
};

const _error = (stage: PipelineStage, message: string, data?: Record<string, unknown>) => {
  const sid = _activeSessionId;
  if (sid) addEntry(sid, createEntry(stage, 'error', message, data));
};

const _endSession = (
  sessionId: string,
  outcome?: 'success' | 'fallback' | 'error' | 'empty',
) => {
  const session = _sessions.get(sessionId);
  if (!session) return;
  session.outcome = outcome;
  const totalMs = Date.now() - session.startedAt;
  console.log(`  ${THIN}`);
  console.log(`  Total: ${totalMs}ms | Outcome: ${(outcome ?? 'unknown').toUpperCase()}`);
  console.log(`${BAR}\n`);
  if (_activeSessionId === sessionId) _activeSessionId = null;
};

const _dump = (lastN: number = 10) => {
  const all = Array.from(_sessions.values());
  const recent = all.slice(-lastN);
  if (recent.length === 0) { console.log('[SearchLog] No sessions recorded yet.'); return; }
  console.log(`\n[SearchLog] Last ${recent.length} of ${all.length} sessions:`);
  for (const s of recent) {
    const totalMs = s.entries.length > 0
      ? new Date(s.entries[s.entries.length - 1].ts).getTime() - s.startedAt
      : 0;
    console.log(`\n${BAR}`);
    console.log(`[SearchLog] "${s.query}"`);
    console.log(BAR);
    for (const e of s.entries) console.log(formatEntry(e));
    console.log(`  ${THIN}`);
    console.log(`  Total: ${totalMs}ms | Outcome: ${(s.outcome ?? 'unknown').toUpperCase()}`);
    console.log(`${BAR}\n`);
  }
};

const _getSessions = (): PipelineSession[] => Array.from(_sessions.values());

const _clear = () => {
  _sessions.clear();
  _activeSessionId = null;
};

// ─── Food Summarizer (for readable logs) ─────────────────────────────────────

interface SummarizableFood {
  name: string;
  nutrition?: { calories: number; protein: number; carbs: number; fat: number };
  source?: string;
  servings?: Array<{ label: string; gramWeight: number }>;
}

export const summarizeFoods = (foods: SummarizableFood[]) =>
  foods.map(f => ({
    name: f.name,
    cal:  f.nutrition?.calories,
    p:    f.nutrition?.protein,
    c:    f.nutrition?.carbs,
    f:    f.nutrition?.fat,
    src:  f.source,
    srvs: f.servings?.length ?? 0,
  }));

// ─── Export (production = no-ops) ────────────────────────────────────────────

export const searchLog = __DEV__
  ? {
      startSession: _startSession,
      autoStep:     _autoStep,
      info:         _info,
      warn:         _warn,
      error:        _error,
      endSession:   _endSession,
      dump:         _dump,
      getSessions:  _getSessions,
      clear:        _clear,
      get activeSession() { return _activeSessionId; },
    }
  : {
      startSession: (_q: string) => '',
      autoStep: (_s: PipelineStage, _m: string, _d?: Record<string, unknown>) => NOOP_STEP,
      info:     NOOP as (_s: PipelineStage, _m: string, _d?: Record<string, unknown>) => void,
      warn:     NOOP as (_s: PipelineStage, _m: string, _d?: Record<string, unknown>) => void,
      error:    NOOP as (_s: PipelineStage, _m: string, _d?: Record<string, unknown>) => void,
      endSession: NOOP as (_id: string, _o?: string) => void,
      dump:       NOOP as (_n?: number) => void,
      getSessions: () => [] as PipelineSession[],
      clear: NOOP,
      get activeSession() { return null as string | null; },
    };
