// Table storage for the trigger monitor, against an in-memory fake database (never a real one).
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path'), ts = require('typescript'), vm = require('node:vm')
const now = Date.parse('2026-12-01T10:00:00.000Z'), email = 'owner@example.com'
const sandboxEnv = { NEXTAUTH_SECRET: 'test-only-secret-that-is-longer-than-32-bytes', NEXT_PUBLIC_APP_URL: 'https://crm.example.com' }
let fakePool
const cache = {}
function load(file) {
  file = path.resolve(file); if (cache[file]) return cache[file].exports
  const module = { exports: {} }; cache[file] = module
  const req = id => {
    if (id === '../db') return { getPool: async () => fakePool }
    if (id.startsWith('.')) return load(path.resolve(path.dirname(file), id + '.ts'))
    return require(id)
  }
  const js = ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2021, esModuleInterop: true } }).outputText
  vm.runInNewContext(js, { module, exports: module.exports, require: req, process: { ...process, env: sandboxEnv }, Buffer, URL, console, Date, setTimeout }); return module.exports
}
const tables = load('lib/trigger-monitor/tables.ts'), m = load('lib/trigger-monitor/model.ts'), fns = load('lib/trigger-monitor/fns.ts')
const FN_COLS = ['fn_key', 'email', 'project_name', 'function_name', 'process_type', 'first_seen', 'last_run_at', 'running', 'recent_runs', 'hours', 'assignee', 'acknowledged_at', 'snoozed_until', 'snooze_reason', 'notes', 'alerted_for', 'doc']

/** In-memory stand-in for tm_settings, tm_functions, email_trigger_state and INFORMATION_SCHEMA. */
function fakeDb({ columns = FN_COLS, fks = [], blob } = {}) {
  const db = { settings: new Map(), functions: new Map(), blob, log: [], columns, fks }
  db.query = async (sql, p = []) => {
    const q = sql.replace(/\s+/g, ' ').trim(); db.log.push(q.split(' ').slice(0, 4).join(' '))
    if (q.startsWith('SELECT COLUMN_NAME')) return [p[0] === 'tm_functions' ? db.columns.map(name => ({ name })) : [{ name: 'setting_key' }, { name: 'setting_value' }], null]
    if (q.includes('INFORMATION_SCHEMA.TABLES')) return [[{ n: 0 }], null] // tm_project_accounts absent: projects stay in state
    if (q.startsWith('SELECT CONSTRAINT_NAME')) return [db.fks.map(name => ({ name })), null]
    if (q.startsWith('SELECT setting_key, setting_value')) return [[...db.settings].filter(([k]) => k.startsWith('tmon.')).map(([setting_key, setting_value]) => ({ setting_key, setting_value })), null]
    if (q.startsWith('SELECT setting_value')) return [[], null]
    if (q.startsWith('SELECT doc FROM tm_functions')) return [[...db.functions.values()].map(doc => ({ doc })), null]
    if (q.startsWith('SELECT state_json')) return [db.blob === undefined ? [] : [{ state_json: db.blob }], null]
    if (q.startsWith('INSERT IGNORE INTO tm_settings')) { if (!db.settings.has(p[0])) db.settings.set(p[0], p[1]); return [{}, null] }
    if (q.startsWith('INSERT INTO tm_settings')) { db.settings.set(p[0], p[1]); return [{}, null] }
    if (q.startsWith('DELETE FROM tm_settings')) { db.settings.delete(p[0]); return [{}, null] }
    if (q.startsWith('INSERT INTO tm_functions')) { db.functions.set(p[0], p[16]); db.lastFnValues = p; return [{}, null] }
    if (q.startsWith('DELETE FROM tm_functions')) { db.functions.delete(p[0]); return [{}, null] }
    if (q.startsWith('INSERT IGNORE INTO email_trigger_state')) { if (db.blob === undefined) db.blob = p[1]; return [{}, null] }
    if (q.startsWith('UPDATE email_trigger_state')) { db.blob = p[0]; return [{}, null] }
    throw Error('unexpected SQL: ' + q)
  }
  db.execute = db.query
  db.getConnection = async () => ({ query: db.query, execute: db.execute, beginTransaction: async () => db.log.push('BEGIN'), commit: async () => db.log.push('COMMIT'), rollback: async () => db.log.push('ROLLBACK'), release: () => {} })
  return db
}
const iso = t => new Date(t).toISOString()
function richState() {
  const s = m.emptyState()
  s.accounts = [{ email, addedAt: iso(now), connectedAt: iso(now), refreshToken: 'enc-token', lastScan: iso(now), scanCursor: 'cursor', processSyncedAt: iso(now), syncError: 'boom', alertedSyncError: 'boom', expiryWarnedFor: iso(now) }]
  s.projects = [{ key: m.projectKey(email, 'script_123456789'), email, scriptId: 'script_123456789', name: 'Stock tracker', discoveredAt: iso(now), sheetId: 'sheet_123456789', sheetName: 'Stock', functions: ['syncStock'] }]
  s.alertEmails = ['dev@example.com']; s.heartbeat = iso(now); s.truncatedBefore = iso(now - 86400000)
  s.seenRuns = { [email]: { 'k|2026-12-01T09:00:00.123456789Z': 'COMPLETED' } }
  // Google may send nanoseconds, or no fractional part at all: both must survive unchanged.
  fns.ingestProcesses(s, email, [
    { projectName: 'Stock tracker', functionName: 'syncStock', processStatus: 'FAILED', processType: 'TIME_DRIVEN', startTime: '2026-12-01T09:15:00.123456789Z', duration: '1.5s' },
    { projectName: 'Stock tracker', functionName: 'syncStock', processStatus: 'COMPLETED', processType: 'TIME_DRIVEN', startTime: '2026-12-01T09:30:00Z', duration: '2s' },
    { projectName: 'Orders', functionName: 'sendMail', processStatus: 'FAILED', processType: 'TIME_DRIVEN', startTime: '2026-12-01T09:45:00Z', duration: '1s' },
  ], now)
  const f = s.fns[0]; f.assignee = 'dev@example.com'; f.snoozedUntil = iso(now + 3600000); f.snoozeReason = 'known'; f.notes = [{ at: iso(now), by: 'A', text: 'looked' }]; f.alertedFor = 'x'
  f.issue = { status: 'In Progress', priority: 'High', priorityReason: 'r', kind: 'Failed', openedAt: iso(now), updatedAt: iso(now), statusAt: iso(now), history: [{ at: iso(now), by: 'A', action: 'opened' }] }
  return s
}
async function seeded(state = richState(), db = fakeDb()) {
  await tables.saveState(db, { settings: new Map(), fns: new Map() }, tables.splitState(state)); db.log.length = 0; return db
}
// Compare by content: object key order carries no meaning anywhere in the monitor.
const canon = v => Array.isArray(v) ? v.map(canon) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map(k => [k, canon(v[k])])) : v
const same = (a, b) => assert.equal(JSON.stringify(canon(a)), JSON.stringify(canon(b)))

test('tables: state survives split and join unchanged, including odd timestamps, issues and secrets-in-place', () => {
  const s = richState(); same(tables.joinState(new Map([...tables.splitState(s).settings]), [...tables.splitState(s).fns.values()].map(r => r.doc)), s)
})
test('tables: what the page and the alert e-mails compute is identical before and after storage', async () => {
  const s = richState(), db = await seeded(s), back = await tables.loadState(db)
  same(fns.fnDashboard(back, now), fns.fnDashboard(s, now)); same(m.dashboard(back, now), m.dashboard(s, now))
  const alerts = load('lib/trigger-monitor/alerts.ts'); same(alerts.planAlerts(back, 'https://crm.example.com', now, 7), alerts.planAlerts(s, 'https://crm.example.com', now, 7))
})
test('tables: derived columns are queryable and truncated to the DATETIME(3) the table has; doc keeps the exact original', async () => {
  const s = richState(), db = fakeDb(); await tables.saveState(db, { settings: new Map(), fns: new Map() }, tables.splitState(s))
  const row = tables.splitState(s).fns.get(s.fns[0].key).values
  assert.equal(row[FN_COLS.indexOf('first_seen')], '2026-12-01 09:15:00.123'); assert.equal(row[FN_COLS.indexOf('running')], 0)
  assert.ok(db.functions.get(s.fns[0].key).includes('09:15:00.123456789Z'))
})
test('tables: a key longer than the 500-character primary key is hashed, the real key stays inside doc', async () => {
  const s = richState(); s.fns[0].key = email + '|' + 'p'.repeat(300) + '|' + 'f'.repeat(300); const db = await seeded(s), back = await tables.loadState(db)
  assert.ok([...db.functions.keys()].some(k => k.startsWith('sha256:'))); assert.equal(back.fns.find(f => f.projectName === 'Stock tracker').key, s.fns[0].key)
})
test('tables: empty tables refuse to load (never silently start from nothing)', async () => {
  await assert.rejects(tables.loadState(fakeDb()), /backfill/)
})
test('tables: a transaction writes only what changed; a thrown error writes nothing', async () => {
  const s = richState(), db = await seeded(s); const keep = () => {}
  await tables.tablesTransaction(db, st => { st.fns[1].assignee = 'new@example.com' }, keep)
  assert.deepEqual(db.log.filter(x => x.startsWith('INSERT INTO') || x.startsWith('DELETE')), ['INSERT INTO tm_functions (fn_key,'.split(' ').slice(0, 4).join(' ')])
  assert.equal(db.log.filter(x => x.startsWith('INSERT INTO tm_functions')).length, 1)
  db.log.length = 0
  await assert.rejects(tables.tablesTransaction(db, () => { throw Error('Connector identity mismatch') }, keep), /identity mismatch/)
  assert.equal(db.log.filter(x => x.startsWith('INSERT INTO') || x.startsWith('DELETE')).length, 0)
  db.log.length = 0; await tables.tablesTransaction(db, st => { st.accounts[0].scanError = 'x' }, keep)
  assert.equal(db.log.filter(x => x.startsWith('INSERT INTO tm_functions')).length, 0)
})
test('tables: a pruned function is deleted, a changed setting is updated, a cleared one is removed', async () => {
  const db = await seeded(); await tables.tablesTransaction(db, st => { st.fns.pop(); delete st.heartbeat; st.alertEmails = ['z@example.com'] }, () => {})
  assert.equal(db.functions.size, 1); assert.equal(db.settings.has('tmon.heartbeat'), false); same(JSON.parse(db.settings.get('tmon.alert_emails')).v, ['z@example.com'])
})
test('tables: the three rows seeded without a prefix are ignored (alerts stay at today\'s default of nobody)', async () => {
  const db = await seeded(); db.settings.set('alert_emails', JSON.stringify(['a@example.com', 'b@example.com'])); db.settings.set('heartbeat', 'null')
  const s = richState(); delete s.alertEmails; const db2 = await seeded(s); db2.settings.set('alert_emails', JSON.stringify(['a@example.com']))
  assert.equal((await tables.loadState(db2)).alertEmails, undefined)
})
test('tables: readiness reports a missing doc column and a leftover foreign key instead of falling back', async () => {
  tables.resetReadyCache(); await assert.rejects(tables.assertTablesReady(fakeDb({ columns: FN_COLS.filter(c => c !== 'doc') })), /missing column\(s\): doc/)
  tables.resetReadyCache(); await assert.rejects(tables.assertTablesReady(fakeDb({ fks: ['fk_tm_functions_account'] })), /foreign key fk_tm_functions_account/)
  tables.resetReadyCache(); await tables.assertTablesReady(fakeDb()); tables.resetReadyCache()
})

// ---- store.ts routing: default untouched, tables/dual opt-in ----
function withEnv(env, fn) { return async () => { Object.assign(sandboxEnv, { DB_HOST: 'h', DB_NAME: 'n', DB_USER: 'u' }, env); tables.resetReadyCache(); try { await fn() } finally { for (const k of ['DB_HOST', 'DB_NAME', 'DB_USER', 'TRIGGER_MONITOR_STORE']) delete sandboxEnv[k] } } }
const touchesTables = db => db.log.some(x => /tm_settings|tm_functions|COLUMN_NAME|CONSTRAINT_NAME/.test(x))
test('store: default mode only ever touches email_trigger_state row 2', withEnv({}, async () => {
  const s = richState(), db = fakeDb({ blob: JSON.stringify(s) }); fakePool = db; delete cache[path.resolve('lib/trigger-monitor/store.ts')]
  const store = load('lib/trigger-monitor/store.ts')
  same(await store.readMonitor(), s); await store.monitorTransaction(st => { st.heartbeat = 'h' })
  assert.equal(touchesTables(db), false); assert.equal(JSON.parse(db.blob).heartbeat, 'h')
}))
test('store: unknown mode value falls back to the default, not to the tables', withEnv({ TRIGGER_MONITOR_STORE: 'tablez' }, async () => {
  const db = fakeDb({ blob: JSON.stringify(richState()) }); fakePool = db; delete cache[path.resolve('lib/trigger-monitor/store.ts')]
  await load('lib/trigger-monitor/store.ts').readMonitor(); assert.equal(touchesTables(db), false)
}))
test('store: tables mode reads and writes the tables and leaves row 2 alone', withEnv({ TRIGGER_MONITOR_STORE: 'tables' }, async () => {
  const s = richState(), blob = JSON.stringify(s), db = await seeded(s, fakeDb({ blob })); fakePool = db; delete cache[path.resolve('lib/trigger-monitor/store.ts')]
  const store = load('lib/trigger-monitor/store.ts')
  same(await store.readMonitor(), s); await store.monitorTransaction(st => { st.heartbeat = 'h2' })
  assert.equal(db.blob, blob); assert.equal((await store.readMonitor()).heartbeat, 'h2')
}))
test('store: dual mode keeps row 2 identical to the tables so switching back loses nothing', withEnv({ TRIGGER_MONITOR_STORE: 'dual' }, async () => {
  const s = richState(), db = await seeded(s, fakeDb({ blob: JSON.stringify(s) })); fakePool = db; delete cache[path.resolve('lib/trigger-monitor/store.ts')]
  const store = load('lib/trigger-monitor/store.ts')
  await store.monitorTransaction(st => { st.fns[0].assignee = 'x@example.com' })
  same(JSON.parse(db.blob), await tables.loadState(db))
}))
test('store: tables mode on an empty database fails and never overwrites row 2', withEnv({ TRIGGER_MONITOR_STORE: 'dual' }, async () => {
  const blob = JSON.stringify(richState()), db = fakeDb({ blob }); fakePool = db; delete cache[path.resolve('lib/trigger-monitor/store.ts')]
  const store = load('lib/trigger-monitor/store.ts')
  await assert.rejects(store.monitorTransaction(st => { st.heartbeat = 'x' }), /backfill/); assert.equal(db.blob, blob); assert.ok(db.log.includes('ROLLBACK'))
}))
