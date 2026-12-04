// Script ID -> tm_projects link, against an in-memory fake (never a real database).
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path'), ts = require('typescript'), vm = require('node:vm')
const plain = v => JSON.parse(JSON.stringify(v)) // objects from the vm sandbox are another realm
function load(env) {
  const file = path.resolve('lib/trigger-monitor/projects-table.ts'), module = { exports: {} }
  const js = ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2021 } }).outputText
  vm.runInNewContext(js, { module, exports: module.exports, require: () => { throw Error('no real db in tests') }, process: { env } })
  return module.exports
}
function fakeDb(existing = {}) {
  const rows = new Map(Object.entries(existing)), log = []; let next = 500
  return { rows, log, execute: async (sql, p) => {
    log.push(sql.split(' ')[0])
    if (sql.startsWith('SELECT')) return [rows.has(p[0]) ? [{ id: rows.get(p[0]).id }] : []]
    if (sql.startsWith('INSERT')) { const id = next++; rows.set(p[0], { id, name: p[1], owner: p[2], sheet: p[3], type: p[4] }); return [{ insertId: id }] }
    throw Error('unexpected SQL ' + sql)
  } }
}
const project = { scriptId: '1AbCdEfGhIjKlMnOp', name: 'Lead sync', email: 'owner@example.com', sheetId: '1SheetSheetSheet' }

test('no database configured (local file storage): skipped, never opens a connection', async () => {
  assert.deepEqual(plain(await load({}).linkProjectRow(project)), { table: 'off' })
})
test('inserts a new script as a manual tm_projects row, with no switch needed', async () => {
  const db = fakeDb()
  assert.deepEqual(plain(await load({}).linkProjectRow(project, db)), { table: 'inserted', id: 500 })
  assert.deepEqual(db.rows.get(project.scriptId), { id: 500, name: 'Lead sync', owner: 'owner@example.com', sheet: '1SheetSheetSheet', type: 'Sheets' })
})
test('an existing main-CRM row is never changed', async () => {
  const before = { id: 42, name: 'Main CRM name', owner: 'crm@example.com', sheet: null, type: 'Unknown' }
  const db = fakeDb({ [project.scriptId]: { ...before } })
  assert.deepEqual(plain(await load({}).linkProjectRow(project, db)), { table: 'exists', id: 42 })
  assert.deepEqual(db.rows.get(project.scriptId), before)
  assert.deepEqual(db.log, ['SELECT'])
})
test('insert SQL only targets tm_projects and updates nothing on duplicate', () => {
  const { INSERT_PROJECT_SQL } = load({})
  assert.match(INSERT_PROJECT_SQL, /^INSERT INTO tm_projects /)
  assert.match(INSERT_PROJECT_SQL, /ON DUPLICATE KEY UPDATE id = LAST_INSERT_ID\(id\)$/)
})
test('no sheet: container type Unknown, long names cut to the column size', () => {
  const row = load({}).projectRow({ ...project, sheetId: undefined, name: 'x'.repeat(300) })
  assert.equal(row[1].length, 200); assert.equal(row[3], null); assert.equal(row[4], 'Unknown')
})
