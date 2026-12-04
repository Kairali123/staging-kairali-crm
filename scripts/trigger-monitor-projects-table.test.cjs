// Saved scripts in tm_projects / tm_project_accounts / tm_triggers / tm_sheets, through the real store.ts,
// against an in-memory fake database (never a real one).
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path'), ts = require('typescript'), vm = require('node:vm')
const env = { DB_HOST: 'h', DB_NAME: 'n', DB_USER: 'u' }
let fakePool
function loader() {
  const cache = {}
  const load = file => {
    file = path.resolve(file); if (cache[file]) return cache[file].exports
    const module = { exports: {} }; cache[file] = module
    const req = id => id === '../db' ? { getPool: async () => fakePool } : id.startsWith('.') ? load(path.resolve(path.dirname(file), id + '.ts')) : require(id)
    const js = ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2021, esModuleInterop: true } }).outputText
    vm.runInNewContext(js, { module, exports: module.exports, require: req, process: { ...process, env }, Buffer, URL, console, Date, setTimeout }); return module.exports
  }
  return load
}
const plain = v => JSON.parse(JSON.stringify(v)) // objects from the vm sandbox are another realm
const A = 'a@example.com', B = 'b@example.com', C = 'c@example.com'
const SHARED = 'shared_script_1', OWN = 'own_script_123', CRM = 'crm_script_1234', OTHER = 'other_crm_12345'
const t0 = '2026-12-01T10:00:00.000Z'

/** In-memory tm_projects, tm_project_accounts, tm_triggers, tm_sheets and email_trigger_state row 2. */
function fakeDb({ linkTable = true, blob } = {}) {
  const db = { projects: [], links: [], triggers: [], sheets: new Map(), blob, linkTable, log: [], nextId: 900 }
  db.query = async (sql, p = []) => {
    const q = sql.replace(/\s+/g, ' ').trim(); db.log.push(q.slice(0, 40))
    const proj = id => db.projects.find(r => r.id === id)
    if (q.includes('INFORMATION_SCHEMA.TABLES')) return [[{ n: db.linkTable ? 1 : 0 }]]
    if (q.startsWith('SELECT state_json')) return [db.blob === undefined ? [] : [{ state_json: db.blob }]]
    if (q.startsWith('INSERT IGNORE INTO email_trigger_state')) { if (db.blob === undefined) db.blob = p[1]; return [{}] }
    if (q.startsWith('UPDATE email_trigger_state')) { db.blob = p[0]; return [{}] }
    if (q.startsWith('SELECT p.id, p.script_id')) return [db.links.map(l => ({ l, r: proj(l.project_id) })).filter(x => x.r.script_id).sort((x, y) => x.l.added_at - y.l.added_at || x.l.account_email.localeCompare(y.l.account_email)).map(({ l, r }) => {
      const s = db.sheets.get(r.sheet_id)
      return { ...r, account_email: l.account_email, added_at: l.added_at, sheet_owner: s?.owner_email ?? null, sheet_name: s?.name ?? null }
    })]
    if (q.startsWith('SELECT project_id, handler FROM tm_triggers')) return [db.triggers.filter(t => p[0].includes(t.project_id) && !t.removed_at)]
    if (q.startsWith('SELECT id FROM tm_projects WHERE script_id')) return [db.projects.filter(r => r.script_id === p[0]).map(r => ({ id: r.id }))]
    if (q.startsWith('INSERT INTO tm_projects')) {
      const cols = ['script_id', 'project_name', 'owner_email', 'sheet_id', 'container_file_name', 'container_type', 'connector_hash', 'last_inventory_at', 'link_status', 'link_verified_at', 'discovered_via', 'created_at']
      if (db.projects.some(r => r.script_id === p[0])) throw Error('duplicate script_id')
      const row = { id: db.nextId++, link_source: 'trigger-management' }; cols.forEach((c, i) => { row[c] = p[i] }); db.projects.push(row); return [{ insertId: row.id }]
    }
    if (q.startsWith('UPDATE tm_projects SET connector_hash')) { const r = proj(p[1]); if (r.connector_hash == null || r.connector_hash === p[2]) r.connector_hash = p[0]; return [{}] }
    if (q.startsWith('UPDATE tm_projects SET')) {
      const cols = q.slice('UPDATE tm_projects SET '.length, q.indexOf(' WHERE')).split(', ').map(s => s.split(' = ')[0]), r = proj(p[p.length - 1])
      cols.forEach((c, i) => { r[c] = p[i] }); return [{}]
    }
    if (q.startsWith('INSERT IGNORE INTO tm_project_accounts')) { if (!db.links.some(l => l.project_id === p[0] && l.account_email === p[1])) db.links.push({ project_id: p[0], account_email: p[1], added_at: p[2] }); return [{}] }
    if (q.startsWith('DELETE FROM tm_project_accounts')) { db.links = db.links.filter(l => !(l.project_id === p[0] && l.account_email === p[1])); return [{}] }
    if (q.startsWith('INSERT INTO tm_triggers')) { if (!db.triggers.some(t => t.project_id === p[0] && t.handler === p[1] && !t.removed_at)) db.triggers.push({ project_id: p[0], handler: p[1], type: 'unknown', source: 'inferred' }); return [{}] }
    if (q.startsWith('INSERT INTO tm_sheets')) { db.sheets.set(p[0], { owner_email: p[1], name: p[2] }); return [{}] }
    throw Error('unexpected SQL: ' + q)
  }
  db.getConnection = async () => ({ query: db.query, execute: db.query, beginTransaction: async () => db.log.push('BEGIN'), commit: async () => db.log.push('COMMIT'), rollback: async () => db.log.push('ROLLBACK'), release: () => {} })
  return db
}
function legacyState(m) {
  const s = m.emptyState(), p = (email, scriptId, extra = {}) => ({ key: m.projectKey(email, scriptId), email, scriptId, name: 'Proj ' + scriptId, discoveredAt: t0, ...extra })
  s.accounts = [A, B, C].map(email => ({ email, addedAt: t0 }))
  s.projects = [
    p(A, SHARED, { functions: ['runA'], sheetId: 'sheet_1234567890', sheetName: 'Leads', sheetOwner: 'owner@example.com', mappedAt: t0 }),
    p(B, SHARED, { functions: ['runB'] }),
    p(C, SHARED),
    p(A, OWN, { connectorHash: 'page-hash', via: 'drive' }),
    p(B, CRM, { name: 'Renamed by Google', functions: ['crmFn', 'newFn'], connectorHash: 'page-hash-2' }),
  ]
  s.heartbeat = t0
  return s
}
/** A main-CRM row the page also saved (CRM), and one it never saved (OTHER). */
function seedCrm(db) {
  db.projects.push({ id: 7, script_id: CRM, project_name: 'Main CRM name', owner_email: B, connector_hash: 'crm-own-hash', sheet_id: null, container_file_name: null, link_status: 'unverified' })
  db.projects.push({ id: 8, script_id: OTHER, project_name: 'Not the page', owner_email: A, connector_hash: null, sheet_id: null, link_status: 'unverified' })
  db.triggers.push({ project_id: 7, handler: 'crmFn', type: 'time-based', source: 'connector' })
}
const keysOf = s => s.projects.map(p => p.key).sort()

test('tm_project_accounts missing: nothing changes, projects stay in the JSON row', async () => {
  const load = loader(), m = load('lib/trigger-monitor/model.ts'), s = legacyState(m), db = fakeDb({ linkTable: false, blob: JSON.stringify(s) }); fakePool = db
  const store = load('lib/trigger-monitor/store.ts')
  await store.monitorTransaction(st => { st.heartbeat = 'h' })
  assert.equal(JSON.parse(db.blob).projects.length, 5)
  assert.deepEqual(db.projects, []); assert.deepEqual(db.links, [])
})

test('first save moves every JSON project into the tables, and the JSON row keeps none', async () => {
  const load = loader(), m = load('lib/trigger-monitor/model.ts'), s = legacyState(m), db = fakeDb({ blob: JSON.stringify(s) }); fakePool = db; seedCrm(db)
  const store = load('lib/trigger-monitor/store.ts')
  // Before the move, reads already show the JSON projects.
  assert.deepEqual(keysOf(plain(await store.readMonitor())), keysOf(s))
  await store.monitorTransaction(st => { st.heartbeat = 'h' })
  assert.deepEqual(JSON.parse(db.blob).projects, [])
  assert.equal(JSON.parse(db.blob).heartbeat, 'h')

  // One row per Script ID; the shared script is linked to all three accounts.
  const shared = db.projects.find(r => r.script_id === SHARED)
  assert.equal(db.projects.filter(r => r.script_id === SHARED).length, 1)
  assert.deepEqual(db.links.filter(l => l.project_id === shared.id).map(l => l.account_email).sort(), [A, B, C])
  assert.equal(shared.owner_email, A); assert.equal(shared.sheet_id, 'sheet_1234567890'); assert.equal(shared.container_type, 'Sheets')
  assert.equal(shared.link_status, 'verified'); assert.equal(shared.discovered_via, 'manual')
  assert.equal(db.projects.find(r => r.script_id === OWN).discovered_via, 'drive')
  assert.deepEqual(db.sheets.get('sheet_1234567890'), { owner_email: 'owner@example.com', name: 'Leads' })
  // Function names became inferred tm_triggers handlers (both accounts' names).
  assert.deepEqual(db.triggers.filter(t => t.project_id === shared.id).map(t => t.handler).sort(), ['runA', 'runB'])

  // The main-CRM row: linked and renamed (the page may update it), connector hash left as the main CRM set it,
  // existing handler not duplicated.
  const crm = db.projects.find(r => r.id === 7)
  assert.equal(crm.project_name, 'Renamed by Google'); assert.equal(crm.connector_hash, 'crm-own-hash')
  assert.deepEqual(db.triggers.filter(t => t.project_id === 7).map(t => `${t.handler}:${t.source}`), ['crmFn:connector', 'newFn:inferred'])
  assert.deepEqual(db.links.filter(l => l.project_id === 7).map(l => l.account_email), [B])

  // Read back: the same projects as before the move; the unrelated main-CRM row is not the page's.
  const after = plain(await store.readMonitor())
  assert.deepEqual(keysOf(after), keysOf(s))
  assert.ok(!after.projects.some(p => p.scriptId === OTHER))
  const a = after.projects.find(p => p.key === m.projectKey(A, SHARED))
  assert.deepEqual([a.name, a.sheetName, a.sheetOwner, a.functions.sort(), a.mappedAt], ['Proj ' + SHARED, 'Leads', 'owner@example.com', ['runA', 'runB'], t0])
  assert.equal(after.projects.find(p => p.key === m.projectKey(A, OWN)).connectorHash, 'page-hash')

  // A second save does not insert anything again.
  const rows = db.projects.length, links = db.links.length, trig = db.triggers.length
  await store.monitorTransaction(st => { st.heartbeat = 'h2' })
  assert.deepEqual([db.projects.length, db.links.length, db.triggers.length], [rows, links, trig])
})

test('after the move: page changes update tm_projects; Google errors keep only the status', async () => {
  const load = loader(), m = load('lib/trigger-monitor/model.ts'), db = fakeDb({ blob: JSON.stringify(legacyState(m)) }); fakePool = db; seedCrm(db)
  const store = load('lib/trigger-monitor/store.ts')
  await store.monitorTransaction(() => {})
  const key = m.projectKey(A, OWN), when = '2026-12-04T09:00:00.000Z'
  await store.monitorTransaction(st => { const p = st.projects.find(p => p.key === key); p.name = 'New title'; p.functions = ['f1']; p.mapError = 'Google said no'; p.mappedAt = when })
  const row = db.projects.find(r => r.script_id === OWN)
  assert.equal(row.project_name, 'New title'); assert.equal(row.link_status, 'needs_mapping'); assert.equal(new Date(row.link_verified_at).toISOString(), when)
  const p = plain(await store.readMonitor()).projects.find(p => p.key === key)
  assert.deepEqual(p.functions, ['f1']); assert.match(p.mapError, /could not read this script/)
})

test('connector key: set where empty, cleared only if the page set it, never replaces the main CRM key', async () => {
  const load = loader(), m = load('lib/trigger-monitor/model.ts'), db = fakeDb({ blob: JSON.stringify(legacyState(m)) }); fakePool = db; seedCrm(db)
  const store = load('lib/trigger-monitor/store.ts')
  await store.monitorTransaction(() => {})
  await store.monitorTransaction(st => { for (const p of st.projects) delete p.connectorHash })
  assert.equal(db.projects.find(r => r.script_id === OWN).connector_hash, null)
  assert.equal(db.projects.find(r => r.id === 7).connector_hash, 'crm-own-hash')
})

test('new script saved on the page, and an account dropped from a shared script', async () => {
  const load = loader(), m = load('lib/trigger-monitor/model.ts'), db = fakeDb({ blob: JSON.stringify(legacyState(m)) }); fakePool = db; seedCrm(db)
  const store = load('lib/trigger-monitor/store.ts')
  await store.monitorTransaction(() => {})
  await store.monitorTransaction(st => {
    st.projects.push({ key: m.projectKey(C, 'brand_new_12345'), email: C, scriptId: 'brand_new_12345', name: 'Fresh', discoveredAt: t0 })
    st.projects = st.projects.filter(p => p.key !== m.projectKey(C, SHARED))
  })
  const fresh = db.projects.find(r => r.script_id === 'brand_new_12345')
  assert.deepEqual([fresh.project_name, fresh.owner_email, fresh.discovered_via, fresh.link_status], ['Fresh', C, 'manual', 'unverified'])
  const shared = db.projects.find(r => r.script_id === SHARED)
  assert.deepEqual(db.links.filter(l => l.project_id === shared.id).map(l => l.account_email).sort(), [A, B])
  assert.ok(db.projects.includes(shared)) // the tm_projects row itself is never deleted
})
