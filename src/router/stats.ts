/**
 * Per-client token usage statistics. Counts are kept per client name and
 * per UTC day, in memory, and persisted to .router-stats.json after every
 * recorded request.
 */

import fs from 'fs/promises';
import { existsSync, readFileSync } from 'fs';
import type { Usage } from '../types.js';

// A relative path on purpose: this resolves against the working directory,
// exactly like .oauth-tokens.json in token-manager.ts, which is /data in the
// Docker image.
const STATS_FILE = '.router-stats.json';

export interface DayCounters {
  requests: number;
  input_tokens: number;
  output_tokens: number;
  cache_creation_input_tokens: number;
  cache_read_input_tokens: number;
}

/** Client name -> UTC date (YYYY-MM-DD) -> counters. */
export type Stats = Map<string, Map<string, DayCounters>>;

function emptyCounters(): DayCounters {
  return {
    requests: 0,
    input_tokens: 0,
    output_tokens: 0,
    cache_creation_input_tokens: 0,
    cache_read_input_tokens: 0,
  };
}

// Maps are used instead of plain objects because client names come from the
// client's key. Assigning stats['__proto__'] on a plain object would set the
// prototype instead of creating a property, silently dropping that client's
// usage from the serialized file.
function loadStats(): Stats {
  if (!existsSync(STATS_FILE)) {
    return new Map();
  }
  const parsed = JSON.parse(readFileSync(STATS_FILE, 'utf-8')) as Record<
    string,
    Record<string, DayCounters>
  >;
  const stats: Stats = new Map();
  for (const [clientName, days] of Object.entries(parsed)) {
    stats.set(clientName, new Map(Object.entries(days)));
  }
  return stats;
}

const stats: Stats = loadStats();

/** The four time windows shown on the stats page, each as a total of daily counters. */
export interface ClientUsage {
  clientName: string;
  today: DayCounters;
  lastSevenDays: DayCounters;
  lastThirtyDays: DayCounters;
  allTime: DayCounters;
}

/** One client's recorded days, keyed by UTC date (YYYY-MM-DD). */
export interface ClientDays {
  clientName: string;
  days: Map<string, DayCounters>;
}

const ONE_DAY_IN_MILLISECONDS = 24 * 60 * 60 * 1000;

function addCounters(total: DayCounters, counters: DayCounters): void {
  total.requests += counters.requests;
  total.input_tokens += counters.input_tokens;
  total.output_tokens += counters.output_tokens;
  total.cache_creation_input_tokens += counters.cache_creation_input_tokens;
  total.cache_read_input_tokens += counters.cache_read_input_tokens;
}

/**
 * Sums each client's daily counters into the windows shown on the stats page,
 * sorted by client name. Windows are counted in UTC days with today included,
 * so "last 7 days" is today plus the six days before it. Days later than
 * today, which only arise if the system clock was moved back after usage was
 * recorded, count towards all time only.
 *
 * `now` is passed in rather than read from the clock so that one page render
 * can use the same instant for everything it shows; a request that straddles
 * UTC midnight would otherwise label one range and count another.
 */
export function getClientUsage(now: Date): ClientUsage[] {
  const todayString = now.toISOString().slice(0, 10);
  const lastSevenDaysStart = new Date(now.getTime() - 6 * ONE_DAY_IN_MILLISECONDS)
    .toISOString()
    .slice(0, 10);
  const lastThirtyDaysStart = new Date(now.getTime() - 29 * ONE_DAY_IN_MILLISECONDS)
    .toISOString()
    .slice(0, 10);

  const clientNames = [...stats.keys()].sort();
  return clientNames.map((clientName) => {
    const usage: ClientUsage = {
      clientName,
      today: emptyCounters(),
      lastSevenDays: emptyCounters(),
      lastThirtyDays: emptyCounters(),
      allTime: emptyCounters(),
    };
    for (const [day, counters] of stats.get(clientName) as Map<string, DayCounters>) {
      addCounters(usage.allTime, counters);
      if (day > todayString) {
        continue;
      }
      if (day === todayString) {
        addCounters(usage.today, counters);
      }
      if (day >= lastSevenDaysStart) {
        addCounters(usage.lastSevenDays, counters);
      }
      if (day >= lastThirtyDaysStart) {
        addCounters(usage.lastThirtyDays, counters);
      }
    }
    return usage;
  });
}

/**
 * Returns each client's daily counters for the last given number of UTC days,
 * today included, sorted by client name. The charts on the stats page draw one
 * bar per day, so they need the days individually rather than summed into the
 * windows of getClientUsage. Days later than today are left out, as they are
 * there. Clients with nothing recorded in the range are left out, since the
 * charts have nothing to draw for them; the table still lists them. `now`
 * is passed in for the same reason as in getClientUsage.
 */
export function getClientUsageInRange(days: number, now: Date): ClientDays[] {
  const todayString = now.toISOString().slice(0, 10);
  const firstDay = new Date(now.getTime() - (days - 1) * ONE_DAY_IN_MILLISECONDS)
    .toISOString()
    .slice(0, 10);

  const activeClients: ClientDays[] = [];
  for (const clientName of [...stats.keys()].sort()) {
    const rangeDays = new Map<string, DayCounters>();
    for (const [day, counters] of stats.get(clientName) as Map<string, DayCounters>) {
      if (day >= firstDay && day <= todayString) {
        rangeDays.set(day, counters);
      }
    }
    if (rangeDays.size > 0) {
      activeClients.push({ clientName, days: rangeDays });
    }
  }
  return activeClients;
}

async function saveStats(): Promise<void> {
  const serializable = Object.fromEntries(
    [...stats].map(([clientName, days]) => [clientName, Object.fromEntries(days)])
  );
  // Write then rename, like saveTokens in token-manager.ts, so a reader never
  // sees a half-written file. A single temporary name is enough because all
  // writes go through one queue.
  const temporaryFile = `${STATS_FILE}.${process.pid}.tmp`;
  await fs.writeFile(temporaryFile, JSON.stringify(serializable, null, 2), 'utf-8');
  await fs.rename(temporaryFile, STATS_FILE);
}

// Every write is chained onto the previous one. Without the chain, two
// concurrent requests would each start a write-to-temp-then-rename and the
// second rename could land first, leaving the file with the older counts.
let pendingWrite: Promise<void> = Promise.resolve();

/**
 * Adds one request's usage to the client's counters for today (UTC) and
 * persists the result. Resolves once the file has been written.
 */
export async function recordUsage(clientName: string, usage: Usage): Promise<void> {
  const today = new Date().toISOString().slice(0, 10);

  let days = stats.get(clientName);
  if (!days) {
    days = new Map();
    stats.set(clientName, days);
  }
  let counters = days.get(today);
  if (!counters) {
    counters = emptyCounters();
    days.set(today, counters);
  }

  counters.requests += 1;
  counters.input_tokens += usage.input_tokens;
  counters.output_tokens += usage.output_tokens;
  counters.cache_creation_input_tokens += usage.cache_creation_input_tokens ?? 0;
  counters.cache_read_input_tokens += usage.cache_read_input_tokens ?? 0;

  const write = pendingWrite.then(saveStats);
  // A failed write is reported to the request that caused it, but must not
  // reject the chain itself: every later `.then` would otherwise be skipped
  // and no usage would ever be persisted again until a restart.
  pendingWrite = write.catch(() => undefined);
  await write;
}
