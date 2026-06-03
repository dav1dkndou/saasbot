type PollingStatsState = {
  started: number;
  stopped: number;
  skippedSingleFlight: number;
  skippedBackoff: number;
  earlyStops: number;
  backoffHits: number;
};

type PollingStatsKey = keyof PollingStatsState;

const ACTIVE_INVOICE_SUMMARY_LIMIT = 50;

const activeInvoices = new Set<string>();
const stats: PollingStatsState = {
  started: 0,
  stopped: 0,
  skippedSingleFlight: 0,
  skippedBackoff: 0,
  earlyStops: 0,
  backoffHits: 0
};

function incrementStat(key: PollingStatsKey) {
  stats[key] += 1;
}

export function markPollingStarted(invoice: string) {
  activeInvoices.add(invoice);
  incrementStat('started');
}

export function markPollingStopped(invoice: string) {
  activeInvoices.delete(invoice);
  incrementStat('stopped');
}

export function incrementPollingSingleFlightSkip() {
  incrementStat('skippedSingleFlight');
}

export function incrementPollingBackoffSkip() {
  incrementStat('skippedBackoff');
}

export function incrementPollingEarlyStop() {
  incrementStat('earlyStops');
}

export function incrementPollingBackoffHit() {
  incrementStat('backoffHits');
}

export function getPollingStatsSummary() {
  return {
    generatedAt: new Date().toISOString(),
    activeInvoiceCount: activeInvoices.size,
    activeInvoices: Array.from(activeInvoices).slice(0, ACTIVE_INVOICE_SUMMARY_LIMIT),
    counters: { ...stats }
  };
}
