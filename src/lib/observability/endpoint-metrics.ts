export type QuerySource = 'optimizer' | 'raw';

type TableMetrics = {
  count: number;
  durationMs: number;
};

type TableMetricsMap = Record<string, TableMetrics>;

type RequestContextState = {
  endpoint: string;
  requestId: string;
  startedAt: number;
  queryCount: number;
  queryDurationMs: number;
  tables: TableMetricsMap;
};

type EndpointAggregate = {
  requests: number;
  errors: number;
  totalDurationMs: number;
  totalQueryCount: number;
  totalQueryDurationMs: number;
  lastStatus: number;
  lastSeenAt: string;
};

type RequestSample = {
  endpoint: string;
  requestId: string;
  status: number;
  durationMs: number;
  queryCount: number;
  queryDurationMs: number;
  tables: TableMetricsMap;
  createdAt: string;
  error?: string;
};

const REQUEST_HISTORY_LIMIT = 200;
const RECENT_REQUEST_SUMMARY_LIMIT = 50;

const requestContexts = new Map<string, RequestContextState>();
const activeRequestStack: string[] = [];
const endpointAggregates = new Map<string, EndpointAggregate>();
const recentRequests: RequestSample[] = [];

function nowMs() {
  return Date.now();
}

function nowIso() {
  return new Date().toISOString();
}

function createRequestId(endpoint: string) {
  return `${endpoint}-${nowMs()}-${Math.random().toString(36).slice(2, 8)}`;
}

function createRequestState(endpoint: string): RequestContextState {
  return {
    endpoint,
    requestId: createRequestId(endpoint),
    startedAt: nowMs(),
    queryCount: 0,
    queryDurationMs: 0,
    tables: {}
  };
}

function createEmptyAggregate(sample: RequestSample): EndpointAggregate {
  return {
    requests: 0,
    errors: 0,
    totalDurationMs: 0,
    totalQueryCount: 0,
    totalQueryDurationMs: 0,
    lastStatus: sample.status,
    lastSeenAt: sample.createdAt
  };
}

function resolveErrorMessage(error?: unknown): string | undefined {
  if (!error) {
    return undefined;
  }

  return error instanceof Error ? error.message : String(error);
}

function removeActiveRequest(requestId: string) {
  const idx = activeRequestStack.lastIndexOf(requestId);

  if (idx >= 0) {
    activeRequestStack.splice(idx, 1);
  }
}

function getActiveRequestState(): RequestContextState | null {
  const requestId = activeRequestStack[activeRequestStack.length - 1];

  if (!requestId) {
    return null;
  }

  return requestContexts.get(requestId) || null;
}

function updateAggregate(sample: RequestSample) {
  const previous = endpointAggregates.get(sample.endpoint) || createEmptyAggregate(sample);

  endpointAggregates.set(sample.endpoint, {
    requests: previous.requests + 1,
    errors: previous.errors + (sample.error ? 1 : 0),
    totalDurationMs: previous.totalDurationMs + sample.durationMs,
    totalQueryCount: previous.totalQueryCount + sample.queryCount,
    totalQueryDurationMs: previous.totalQueryDurationMs + sample.queryDurationMs,
    lastStatus: sample.status,
    lastSeenAt: sample.createdAt
  });
}

function pushRecentRequest(sample: RequestSample) {
  recentRequests.push(sample);

  if (recentRequests.length > REQUEST_HISTORY_LIMIT) {
    recentRequests.shift();
  }
}

function finalizeRequest(state: RequestContextState, status: number, error?: unknown) {
  const sample: RequestSample = {
    endpoint: state.endpoint,
    requestId: state.requestId,
    status,
    durationMs: nowMs() - state.startedAt,
    queryCount: state.queryCount,
    queryDurationMs: state.queryDurationMs,
    tables: state.tables,
    createdAt: nowIso(),
    error: resolveErrorMessage(error)
  };

  updateAggregate(sample);
  pushRecentRequest(sample);
}

export async function withEndpointMetrics<T extends Response>(
  endpoint: string,
  handler: () => Promise<T>
): Promise<T> {
  const state = createRequestState(endpoint);
  const { requestId } = state;

  requestContexts.set(requestId, state);
  activeRequestStack.push(requestId);

  try {
    const response = await handler();
    finalizeRequest(state, response.status);
    return response;
  } catch (error) {
    finalizeRequest(state, 500, error);
    throw error;
  } finally {
    removeActiveRequest(requestId);
    requestContexts.delete(requestId);
  }
}

export function recordSupabaseQuery(table: string, durationMs: number, _source: QuerySource = 'raw') {
  const state = getActiveRequestState();

  if (!state) {
    return;
  }

  state.queryCount += 1;
  state.queryDurationMs += durationMs;

  const current = state.tables[table] || { count: 0, durationMs: 0 };

  state.tables[table] = {
    count: current.count + 1,
    durationMs: current.durationMs + durationMs
  };
}

export async function measureSupabaseQuery<T>(table: string, fn: () => PromiseLike<T> | T): Promise<T> {
  const startedAt = nowMs();

  try {
    return await fn();
  } finally {
    recordSupabaseQuery(table, nowMs() - startedAt, 'raw');
  }
}

export function getEndpointMetricsSummary() {
  const endpoints = Array.from(endpointAggregates.entries()).map(([endpoint, aggregate]) => ({
    endpoint,
    requests: aggregate.requests,
    errors: aggregate.errors,
    avgDurationMs:
      aggregate.requests > 0 ? Number((aggregate.totalDurationMs / aggregate.requests).toFixed(2)) : 0,
    avgQueryCount:
      aggregate.requests > 0 ? Number((aggregate.totalQueryCount / aggregate.requests).toFixed(2)) : 0,
    avgQueryDurationMs:
      aggregate.requests > 0
        ? Number((aggregate.totalQueryDurationMs / aggregate.requests).toFixed(2))
        : 0,
    lastStatus: aggregate.lastStatus,
    lastSeenAt: aggregate.lastSeenAt
  }));

  return {
    generatedAt: nowIso(),
    endpoints,
    recentRequests: recentRequests.slice(-RECENT_REQUEST_SUMMARY_LIMIT)
  };
}
