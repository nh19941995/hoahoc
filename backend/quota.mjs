// Daily free allowances shared by both API hosts. Static files bypass the API.
const warnAt = { requests: 90_000, rowsRead: 4_500_000, rowsWritten: 90_000 };
const utcDay = () => new Date().toISOString().slice(0, 10);

// The only caller is the internal USAGE binding. Store a single aggregate row,
// never a request URL, a query, an account ID or a user's data.
export class DailyUsage {
  constructor(ctx, env) {
    this.sql = ctx.storage.sql;
    this.sql.exec('CREATE TABLE IF NOT EXISTS usage (id INTEGER PRIMARY KEY, day TEXT, requests INTEGER, reads INTEGER, writes INTEGER)');
    this.seed = env.USAGE_START?.split(','); // Optional first-day Analytics totals before rollout.
  }

  async fetch(request) {
    const {day, rowsRead, rowsWritten} = await request.json();
    if (day !== utcDay()) return new Response(null, {status:204});
    if (this.warned !== day) {
      // No await between reading and updating the counters in this object.
      const [previous] = this.sql.exec('SELECT * FROM usage WHERE id=1');
      const [initialDay, requests, reads, writes] = this.seed || [];
      const current = previous?.day === day ? previous :
        (!previous && initialDay === day ? {requests:+requests, reads:+reads, writes:+writes} :
          {requests:0, reads:0, writes:0});
      current.requests++;
      current.reads += rowsRead;
      current.writes += rowsWritten;
      this.sql.exec(`INSERT INTO usage VALUES(1,?,?,?,?) ON CONFLICT(id) DO UPDATE SET
        day=excluded.day, requests=excluded.requests, reads=excluded.reads, writes=excluded.writes`,
        day, current.requests, current.reads, current.writes);
      if (current.requests >= warnAt.requests || current.reads >= warnAt.rowsRead ||
          current.writes >= warnAt.rowsWritten) this.warned = day;
    }
    return new Response(null, {status:this.warned === day ? 200 : 204});
  }
}

// D1's first() omits metadata. Read the same result once via all() and return
// the first row. Batch receives the original prepared statements, not wrappers.
export function countRows(db, usage) {
  function record(result) {
    usage.rowsRead += result.meta?.rows_read ?? 0;
    usage.rowsWritten += result.meta?.rows_written ?? 0;
    return result;
  }
  function wrap(statement) {
    return {
      statement,
      bind: (...args) => wrap(statement.bind(...args)),
      all: async () => record(await statement.all()),
      run: async () => record(await statement.run()),
      async first() { return (await this.all()).results[0] ?? null; }
    };
  }
  return {
    prepare: query => wrap(db.prepare(query)),
    async batch(list) {
      const results = await db.batch(list.map(item => item.statement));
      return results.map(record);
    }
  };
}

// Piggyback on regular traffic, including the existing presence check. Never
// add a public polling endpoint or make a working API depend on this meter.
let warnedDay;
export async function withUsage(env, action) {
  if (!env.USAGE) return action(env);
  const day = utcDay();
  const usage = {day, rowsRead:0, rowsWritten:0};
  const counting = warnedDay !== day;
  const response = await action(counting && env.DB ? {...env, DB:countRows(env.DB, usage)} : env);
  if (counting) {
    let timeout;
    try {
      const meter = env.USAGE.get(env.USAGE.idFromName('daily'), {locationHint:'apac'});
      const result = await Promise.race([
        meter.fetch('https://usage.internal/', {method:'POST', body:JSON.stringify(usage)}),
        new Promise(resolve => { timeout = setTimeout(resolve, 1200); })
      ]);
      if (result?.status === 200 && day === utcDay()) warnedDay = day;
    } catch {
      // A meter outage must not disable login, grading or backups.
    } finally { clearTimeout(timeout); }
  }
  if (response && warnedDay === day) response.headers.set('X-Quiz-Quota', day);
  return response;
}
