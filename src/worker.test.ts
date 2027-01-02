// The worker against the real backlog command, on boards made in a temporary folder. Without the command these tests fail.
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, assert, mockHost, mountWorker, test, type TestWorker } from 'orca/testing'
import { findBacklog, listCards, parseConfig } from './cli'
import { placesOf, readFolders } from './folders'
import { moveEdits, reorderEdits } from './order'
import type { Answer, Board, Card } from './protocol'
import * as main from './worker'
import { askWorker, isRefused } from '../web/ask'
import { applyFilter, countFilters, filterChoices, fitFilter, NO_FILTER, readFilter, toggle, wholeOrder } from '../web/filter'
import { keepOpenBoard } from '../web/keep'
import { stateHue, stateParts } from '../web/states'

const command = await findBacklog()
const made: string[] = []
let worker: TestWorker | undefined
afterEach(async () => {
  await worker?.deactivate()
  worker = undefined
  for (const folder of made.splice(0)) rmSync(folder, { recursive: true, force: true })
})

const backlog = (folder: string, ...args: string[]) => execFileSync(command, args, { cwd: folder, encoding: 'utf8', stdio: 'pipe' })

function project(folder: string, prefix: string, titles: string[]): void {
  mkdirSync(folder, { recursive: true })
  backlog(folder, 'init', prefix, '--defaults', '--task-prefix', prefix, '--no-agent-instructions', '--no-git')
  for (const title of titles) backlog(folder, 'task', 'create', title)
}
/** The text of a card's own file in a single project. */
function cardFile(folder: string, id: string): string {
  const tasks = join(folder, 'backlog/tasks')
  return readFileSync(join(tasks, readdirSync(tasks).find((name) => name.startsWith(`${id.toLowerCase()} `)) as string), 'utf8')
}
function temporary(): string {
  const folder = mkdtempSync(join(tmpdir(), 'backlog-md-kanban-'))
  made.push(folder)
  return folder
}
async function start(folder: string | string[], options: Parameters<typeof mockHost>[0] = {}): Promise<TestWorker> {
  worker = await mountWorker(main, { host: mockHost({ settings: { folder }, ...options }) })
  return worker
}
function good<T>(answer: Answer<T>): T {
  assert.ok(answer.ok, answer.ok ? '' : answer.message)
  return answer as T
}
const load = async (from: TestWorker, project?: string | null, folder?: string): Promise<Board> =>
  good(await from.request('board.load', project === undefined ? {} : { folder, project })).board
const column = (board: Board, status: string) => board.cards.filter((card) => card.status === status).map((card) => card.title)

test('reads the columns and cards of a single project', async () => {
  const folder = temporary()
  project(folder, 'one', ['First', 'Second'])
  const board = await load(await start(folder))
  assert.deepEqual(board.config.statuses, ['To Do', 'In Progress', 'Done'])
  assert.deepEqual(column(board, 'To Do'), ['First', 'Second'])
  assert.equal(board.project, null)
  assert.deepEqual(worker?.refusals, [])
})

test('reads one project of a workspace at a time', async () => {
  const folder = temporary()
  project(folder, 'root', [])
  project(join(folder, 'a'), 'aa', ['In a'])
  project(join(folder, 'b'), 'bb', ['In b'])
  backlog(folder, 'workspace', 'add', 'a', 'b')
  const from = await start(folder)
  const board = await load(from)
  assert.deepEqual(board.projects.map((item) => item.id), ['a', 'b'])
  assert.deepEqual(column(board, 'To Do'), ['In a'])
  assert.deepEqual(column(await load(from, 'b'), 'To Do'), ['In b'])
})

test('loads the folder that an older version saved', async () => {
  assert.deepEqual(readFolders(undefined), [])
  assert.deepEqual(readFolders(''), [])
  assert.deepEqual(readFolders(' ~/garden '), [{ set: '~/garden', folder: join(homedir(), 'garden') }])
  assert.deepEqual(readFolders(['/boards/garden', '/boards/bakery/', '/boards/garden/', 3, ' ']).map((item) => item.folder), ['/boards/garden', '/boards/bakery'])
  // The manifest no longer declares it, so nothing but the kept value is there.
  const { contributes, capabilities } = JSON.parse(readFileSync(new URL('../orca-plugin.json', import.meta.url), 'utf8'))
  assert.equal(contributes.settings, undefined)
  assert.ok(capabilities.some((item: { kind: string }) => item.kind === 'settings:own'))
  assert.ok(!capabilities.some((item: { kind: string }) => item.kind === 'storage:own'))

  const root = temporary()
  const [garden, village] = [join(root, 'garden'), join(root, 'village')]
  project(garden, 'gar', ['Plant'])
  project(join(village, 'mill'), 'mil', ['Grind'])
  writeFileSync(join(village, 'backlog.config.yml'), 'projects:\n  - mill\n')
  const from = await start(village)
  assert.deepEqual([(await load(from)).project, column(await load(from), 'To Do')], ['mill', ['Grind']])
  good(await from.request('folder.add', { folder: garden }))
  assert.deepEqual(from.host.data().settings, { folder: [village, garden] })
  await from.deactivate()

  // It could be inside a board then. With a second one, the board's own folder takes its place.
  mkdirSync(join(garden, 'docs/deep'), { recursive: true })
  const deep = await start(join(garden, 'docs/deep'))
  assert.deepEqual(column(await load(deep), 'To Do'), ['Plant'])
  good(await deep.request('folder.add', { folder: village }))
  assert.deepEqual(deep.host.data().settings, { folder: [garden, village] })
})

test('shows the projects of several folders in one list', async () => {
  const root = temporary()
  const [garden, village] = [join(root, 'garden'), join(root, 'village')]
  project(garden, 'gar', ['Plant', 'Water'])
  // A workspace without a board of its own: only a list of projects.
  mkdirSync(village)
  project(join(village, 'mill'), 'mil', ['Grind'])
  project(join(village, 'inn'), 'inn', [])
  writeFileSync(join(village, 'backlog.config.yml'), 'projects:\n  - mill\n  - inn\n')
  // The mill is named by itself too, and is still there only once.
  const from = await start([garden, village, join(village, 'mill')])
  const board = await load(from)
  assert.deepEqual(
    board.projects.map(({ folder, id, openTasks }) => [folder, id, openTasks]),
    [[garden, null, 2], [village, 'mill', 1], [village, 'inn', 0]]
  )
  assert.deepEqual(board.problems, [])
  assert.deepEqual([board.folder, column(board, 'To Do')], [garden, ['Plant', 'Water']])
  assert.deepEqual(column(await load(from, 'mill', village), 'To Do'), ['Grind'])
  // A page from before there were several folders names only the project.
  assert.equal((await load(from, 'inn')).project, 'inn')
  // Finished cards don't count as open.
  backlog(garden, 'task', 'edit', board.cards[0]!.id, '--status', 'Done')
  assert.equal((await load(from)).projects[0]?.openTasks, 1)
})

test('names the folder that failed and loads the others', async () => {
  const root = temporary()
  const [garden, broken, gone] = ['garden', 'broken', 'gone'].map((name) => join(root, name)) as [string, string, string]
  project(garden, 'gar', ['Plant'])
  project(broken, 'bro', ['Lost'])
  writeFileSync(join(broken, 'backlog/config.yml'), 'statuses: [unclosed\n')
  const from = await start([gone, broken, garden])
  const board = await load(from, null, gone)
  assert.deepEqual([board.folder, column(board, 'To Do')], [garden, ['Plant']])
  assert.deepEqual(board.folders.map((item) => item.folder), [gone, broken, garden])
  assert.deepEqual(board.problems.map((problem) => problem.folder), [gone, broken])
  const [first, second] = board.problems.map((problem) => problem.message)
  assert.match(first as string, /gone does not exist/)
  assert.match(second as string, /broken.*invalid value for "statuses"/)
  // Back again, and it loads without a change of the list.
  project(gone, 'gon', ['Found'])
  assert.deepEqual(column(await load(from, null, gone), 'To Do'), ['Found'])

  await from.deactivate()
  rmSync(gone, { recursive: true })
  const none = await (await start([broken, gone])).request('board.load', {})
  assert.ok(!none.ok)
  assert.match(none.message, /statuses[^]*\n.*gone/)
  assert.deepEqual(none.folders?.map((item) => item.folder), [broken, gone])
})

test('names the project of a workspace that failed', async () => {
  const village = temporary()
  project(join(village, 'mill'), 'mil', ['Grind'])
  project(join(village, 'inn'), 'inn', ['Paint'])
  const list = join(village, 'backlog.config.yml')
  writeFileSync(list, 'projects:\n  - mill\n  - inn\n')
  const from = await start([village])
  assert.equal((await load(from, 'mill', village)).project, 'mill')
  writeFileSync(join(village, 'mill/backlog/config.yml'), 'statuses: [unclosed\n')
  const broken = await load(from, 'mill', village)
  assert.equal(broken.project, 'inn')
  assert.deepEqual(broken.problems.map(({ folder, project }) => [folder, project]), [[village, 'mill']])
  assert.match(broken.problems[0]?.message as string, /mill.*invalid value for "statuses"/)
  rmSync(join(village, 'mill'), { recursive: true })
  assert.match((await load(from, 'mill', village)).problems[0]?.message as string, /mill does not exist/)
  // The only project is broken: that is no empty board named after the workspace.
  writeFileSync(list, 'projects:\n  - mill\n')
  const none = await from.request('board.load', {})
  assert.ok(!none.ok)
  assert.match(none.message, /mill does not exist/)
})

test('keeps the open board when it fails, with a fresh list', () => {
  const entry = (folder: string, id: string | null, openTasks = 1) => ({ folder, id, name: id ?? folder, openTasks })
  const info = (where: { folder: string; project: string | null }, projects: object[], problems: object[] = [], folders: string[] = ['/v', '/g']) =>
    ({ ...where, projects, problems, folders: folders.map((folder) => ({ set: folder, folder })), config: { projectName: where.folder } }) as unknown as Omit<Board, 'cards'>
  const mill = { folder: '/v', project: 'mill' }
  const old = info(mill, [entry('/v', 'mill'), entry('/v', 'inn'), entry('/g', null)])
  const next = (problems: object[]) => info({ folder: '/v', project: 'inn' }, [entry('/v', 'inn', 5), entry('/g', null), entry('/new', null)], problems, ['/v', '/g', '/new'])
  for (const problem of [{ folder: '/v', project: 'mill', message: 'x' }, { folder: '/v', message: 'x' }]) {
    const kept = keepOpenBoard(old, next([problem]))
    assert.ok(kept)
    assert.deepEqual([kept.folder, kept.project, kept.config.projectName, kept.problems], ['/v', 'mill', '/v', [problem]])
    assert.deepEqual(kept.projects.map((item) => [item.id ?? item.folder, item.openTasks]), [['inn', 5], ['/g', 1], ['/new', 1], ['mill', 1]])
    assert.equal(kept.folders.length, 3)
  }
  // Another project fails, or the open one is no longer there: then the answer shows.
  assert.equal(keepOpenBoard(old, next([{ folder: '/v', project: 'other', message: 'x' }])), null)
  assert.equal(keepOpenBoard(old, next([])), null)
  assert.equal(keepOpenBoard(old, old), null)
})

/**
 * What Orca does with a request of the page before the worker sees it: only JSON passes, and a field that is undefined is
 * not JSON. The worker of the test takes anything, so without this a test would pass that fails in Orca.
 */
function asOrca<T>(input: T): T {
  const isJson = (value: unknown): boolean =>
    value === null || typeof value === 'string' || typeof value === 'boolean' || Number.isFinite(value) ||
    (Array.isArray(value) && Array.from(value).every(isJson)) ||
    (typeof value === 'object' && Object.getPrototypeOf(value) === Object.prototype && Object.values(value as object).every(isJson))
  if (input !== undefined && !isJson(input)) throw Object.assign(new Error('input: Invalid input'), { code: 'invalid_params' })
  return input
}

/** The page's own module for the saved view, in a side panel that kept `kept`, or at a place with its storage. */
async function savedView(kept: string | Map<string, string>, place = 'panel') {
  const storage = typeof kept === 'string' ? new Map([['panel-view', kept]]) : kept
  const window = { localStorage: { getItem: (key: string) => storage.get(key) ?? null, setItem: (key: string, value: string) => void storage.set(key, value) } }
  Object.assign(globalThis, { document: { documentElement: { dataset: { place } } }, window })
  return import('../web/view')
}

test('shows the project that an older version had open', async () => {
  const root = temporary()
  const [garden, village] = [join(root, 'garden'), join(root, 'village')]
  project(garden, 'gar', ['Plant'])
  for (const name of ['mill', 'inn']) project(join(village, name), name, [`In the ${name}`])
  writeFileSync(join(village, 'backlog.config.yml'), 'projects:\n  - mill\n  - inn\n')
  // As 0.5.0 wrote them: a project, or null for a single one, and never a folder.
  for (const [folder, project, title] of [[village, 'inn', 'In the inn'], [garden, null, 'Plant']] as const) {
    const { readView, savedWhere } = await savedView(JSON.stringify({ project, address: '/board', left: 0, tops: {}, filter: { text: '', labels: [], priorities: [] } }))
    const from = await start(folder)
    const { board } = good(await from.request('board.load', asOrca(savedWhere(readView()) ?? {})))
    assert.deepEqual([board.folder, board.project, column(board, 'To Do')], [folder, project, [title]])
    await from.deactivate()
  }
})

test('takes from a kept view only what it understands', async () => {
  const whole = { folder: '/boards/garden', project: null, address: '/board?task=GAR-1', left: 4, tops: { Done: 8 }, filter: { text: 'a', labels: ['b'], priorities: [] }, filterOpen: true }
  const { parseView, readView, savedWhere } = await savedView(JSON.stringify(whole))
  assert.deepEqual(readView(), whole)
  assert.deepEqual(savedWhere(whole), { folder: '/boards/garden', project: null })
  for (const kept of [undefined, null, 3, 'view', [], { folder: 3, project: {}, address: 'board', left: '4', tops: 'x', filterOpen: 1 }, { address: '/board/%E0%A4%A' }]) {
    assert.deepEqual(parseView(kept), {}, JSON.stringify(kept))
    assert.equal(savedWhere(parseView(kept)), undefined)
  }
  assert.deepEqual(parseView({ left: NaN, tops: { Done: '8', Next: 2 }, filter: 'x', other: 1 }), { tops: { Next: 2 }, filter: NO_FILTER })
  for (const kept of ['null', '{"project":', '"text"', '']) {
    const { readView } = await savedView(kept)
    assert.deepEqual(readView(), {}, kept)
  }
})

test('sends Orca nothing that is not JSON', async () => {
  const sent: unknown[] = []
  Object.assign(globalThis, { orca: { plugin: { request: async (_name: string, input: unknown) => sent.push(asOrca(input)) } } })
  assert.throws(() => asOrca({ folder: undefined, project: 'inn' }), /input: Invalid input/)
  await askWorker('board.load', { folder: undefined, project: 'inn' })
  await askWorker('board.load', {})
  await askWorker('task.reorder', { folder: '/boards/garden', project: null, taskId: 'GAR-1', targetStatus: 'Done', orderedTaskIds: [], force: undefined })
  assert.deepEqual(sent, [{ project: 'inn' }, {}, { folder: '/boards/garden', project: null, taskId: 'GAR-1', targetStatus: 'Done', orderedTaskIds: [] }])
  assert.ok(isRefused(Object.assign(new Error(), { code: 'invalid_params' })))
  assert.ok(!isRefused(new Error('input: Invalid input')))
  // Every request of the page goes this way.
  const web = new URL('../web/', import.meta.url)
  const direct = readdirSync(web, { recursive: true }).map(String).filter((name) => /\.tsx?$/.test(name) && /plugin\s*\.request/.test(readFileSync(new URL(name, web), 'utf8')))
  assert.deepEqual(direct, ['ask.ts'])
})

test('adds a folder only when it holds a board, and only once', async () => {
  const root = temporary()
  const [garden, bakery, empty, village] = ['garden', 'bakery', 'empty', 'village'].map((name) => join(root, name)) as [string, string, string, string]
  project(garden, 'gar', ['Plant'])
  project(bakery, 'bak', ['Bake'])
  project(join(village, 'mill'), 'mil', ['Grind'])
  writeFileSync(join(village, 'backlog.config.yml'), 'projects:\n  - mill\n')
  mkdirSync(empty)
  const from = await start([])
  for (const [folder, said] of [[empty, /no Backlog\.md board in .*empty/], [join(root, 'gone'), /gone does not exist/], ['bakery', /full path/], [' ', /Type a folder/]] as const) {
    const refused = await from.request('folder.add', { folder })
    assert.ok(!refused.ok)
    assert.match(refused.message, said)
  }
  assert.deepEqual(from.host.data().settings, { folder: [] })
  const add = async (folder: string) => good(await from.request('folder.add', { folder })).where
  assert.deepEqual(await add(` ${garden} `), { folder: garden })
  const where = await add(bakery)
  const { board } = good(await from.request('board.load', where))
  assert.deepEqual([board.folder, board.projects.length], [bakery, 2])
  await add(village)
  // The same again, by another spelling, by a link, and as a project of a workspace that is there.
  symlinkSync(garden, join(root, 'link'))
  assert.deepEqual(await add(`${garden}/`), { folder: garden })
  assert.deepEqual(await add(join(root, 'link')), { folder: garden })
  assert.deepEqual(await add(join(village, 'mill')), { folder: village, project: 'mill' })
  assert.deepEqual(from.host.data().settings, { folder: [garden, bakery, village] })
})

test('adds folders that come at the same time one after the other', async () => {
  const root = temporary()
  const folders = ['garden', 'bakery'].map((name) => join(root, name))
  for (const folder of folders) project(folder, 'one', ['First'])
  const from = await start([])
  for (const answer of await Promise.all(folders.map((folder) => from.request('folder.add', { folder })))) good(answer)
  assert.deepEqual(from.host.data().settings, { folder: folders })
})

test('takes no folder inside a board for a board of its own', async () => {
  const garden = join(temporary(), 'garden')
  project(garden, 'gar', ['Plant'])
  const deep = join(garden, 'docs/deep')
  mkdirSync(deep, { recursive: true })
  const from = await start([garden, deep])
  const board = await load(from, null, deep)
  assert.deepEqual([board.folder, board.projects.length], [garden, 1])
  assert.match(board.problems[0]?.message as string, /no Backlog\.md board in .*deep itself/)
  good(await from.request('folder.remove', { folder: deep }))
  const refused = await from.request('folder.add', { folder: deep })
  assert.ok(!refused.ok)
  assert.match(refused.message, /deep itself\. It is inside the one of .*garden\./)
  // Nor a link to such a folder, wherever it is. One to the board itself is as good as the board.
  const links = temporary()
  symlinkSync(deep, join(links, 'deep'))
  symlinkSync(garden, join(links, 'garden'))
  const linked = await from.request('folder.add', { folder: join(links, 'deep') })
  assert.ok(!linked.ok)
  assert.match(linked.message, /deep itself\. It is inside the one of .*garden\./)
  assert.deepEqual(from.host.data().settings, { folder: [garden] })
  await from.deactivate()
  const other = await start([])
  assert.deepEqual(good(await other.request('folder.add', { folder: join(links, 'garden') })).where, { folder: join(links, 'garden') })
  assert.deepEqual(column(await load(other), 'To Do'), ['Plant'])
})

test('takes a folder off the list and leaves its files alone', async () => {
  const root = temporary()
  const [garden, village, gone] = [join(root, 'garden'), join(root, 'village'), join(root, 'gone')]
  project(garden, 'gar', ['Plant'])
  for (const name of ['mill', 'inn']) project(join(village, name), name, ['First'])
  writeFileSync(join(village, 'backlog.config.yml'), 'projects:\n  - mill\n  - inn\n')
  const from = await start([garden, village, gone])
  const files = () => readdirSync(root, { recursive: true }).map(String).sort()
  const before = files()
  const remove = async (folder: string) => good(await from.request('folder.remove', { folder })).folders.map((item) => item.folder)
  assert.deepEqual(await remove(gone), [garden, village])
  assert.deepEqual((await load(from, 'inn', village)).problems, [])
  assert.deepEqual(await remove(village), [garden])
  const board = await load(from, 'inn', village)
  assert.deepEqual([board.folder, board.projects.length], [garden, 1])
  assert.deepEqual(await remove(garden), [])
  const none = await from.request('board.load', {})
  assert.ok(!none.ok && none.code === 'no-folder')
  assert.deepEqual(none.folders, [])
  assert.deepEqual(files(), before)
})

test('tells the other view when the list of folders changes', async () => {
  const garden = temporary()
  project(garden, 'gar', ['Plant'])
  const from = await start([])
  good(await from.request('folder.add', { folder: garden }))
  assert.equal(from.posts.at(-1)?.event, 'board.changed')
  const before = from.posts.length
  good(await from.request('folder.remove', { folder: garden }))
  assert.ok(from.posts.length > before)
})

test('tells the other view when a card was moved', async () => {
  const garden = temporary()
  project(garden, 'gar', ['Plant'])
  const from = await start(garden)
  const { cards } = await load(from)
  // A new watch can still report the files that were just written.
  await new Promise((resolve) => setTimeout(resolve, 500))
  const before = from.posts.length
  good(await from.request('task.move', { folder: garden, project: null, taskIds: [cards[0]!.id], targetStatus: 'Done' }))
  for (let tries = 0; tries < 50 && from.posts.length === before; tries++) await new Promise((resolve) => setTimeout(resolve, 100))
  assert.equal(from.posts.at(-1)?.event, 'board.changed')
  assert.ok(from.posts.length > before)
  assert.deepEqual(column(await load(from), 'Done'), ['Plant'])
})

test('moves a card only in its own board when two boards look the same', async () => {
  const root = temporary()
  const [north, south] = [join(root, 'north'), join(root, 'south')]
  for (const folder of [north, south]) project(folder, 'garden', ['First', 'Second'])
  const from = await start([north, south])
  const [card, other] = (await load(from, null, south)).cards as [Card, Card]
  assert.deepEqual((await load(from, null, north)).cards.map((item) => item.id), [card.id, other.id])
  const before = cardFile(north, card.id)
  good(await from.request('task.reorder', { folder: south, project: null, taskId: card.id, targetStatus: 'Done', orderedTaskIds: [card.id] }))
  good(await from.request('task.move', { folder: south, project: null, taskIds: [other.id], targetStatus: 'In Progress' }))
  assert.match(cardFile(south, card.id), /^status: Done$/m)
  assert.match(cardFile(south, other.id), /^status: In Progress$/m)
  assert.equal(cardFile(north, card.id), before)
  assert.deepEqual(column(await load(from, null, north), 'To Do'), ['First', 'Second'])
  assert.equal(good(await from.request('task.view', { folder: south, project: null, id: card.id })).task.status, 'Done')
  assert.equal(good(await from.request('task.view', { folder: north, project: null, id: card.id })).task.status, 'To Do')
})

test('tells projects of the same name apart by their folders', () => {
  const at = (name: string, path: string) => ({ name, path })
  assert.deepEqual(placesOf([at('Garden', '/a/north'), at('Bakery', '/b/shop'), at('garden ', '/a/south')]), ['north', undefined, 'south'])
  assert.deepEqual(placesOf([at('Garden', '/north/garden'), at('Garden', '/south/garden')]), ['north/garden', 'south/garden'])
  assert.deepEqual(placesOf([at('Garden', '/garden'), at('Garden', '/old/garden')]), ['garden', 'old/garden'])
})

test('touches no folder that is not on the list', async () => {
  const root = temporary()
  const [garden, bakery] = [join(root, 'garden'), join(root, 'bakery')]
  project(garden, 'gar', ['Plant'])
  project(bakery, 'bak', ['Bake'])
  const from = await start([garden])
  const where = { folder: bakery, project: null }
  for (const refused of [
    await from.request('task.view', { ...where, id: 'BAK-1' }),
    await from.request('task.move', { ...where, taskIds: ['BAK-1'], targetStatus: 'Done' }),
    await from.request('task.reorder', { ...where, taskId: 'BAK-1', targetStatus: 'Done', orderedTaskIds: ['BAK-1'] })
  ]) {
    assert.ok(!refused.ok)
    assert.match(refused.message, /no longer one of the board folders/)
  }
  assert.match(cardFile(bakery, 'BAK-1'), /^status: To Do$/m)
  assert.equal((await load(from, null, bakery)).folder, garden)
})

test('moves a card to its place in another column', async () => {
  const folder = temporary()
  project(folder, 'one', ['First', 'Second', 'Third'])
  const from = await start(folder)
  const [first, second, third] = (await load(from)).cards
  const move = (card: Card, ids: string[]) =>
    from.request('task.reorder', { folder, project: null, taskId: card.id, targetStatus: 'In Progress', orderedTaskIds: ids })
  good(await move(first, [first.id]))
  good(await move(second, [first.id, second.id]))
  const { changed } = good(await move(third, [first.id, third.id, second.id]))
  assert.equal(changed.find((card) => card.id === third.id)?.status, 'In Progress')
  assert.deepEqual(column(await load(from), 'In Progress'), ['First', 'Third', 'Second'])
  // The change is in the card's own file, and a board that starts fresh shows it there.
  assert.match(cardFile(folder, third.id), /^status: In Progress$/m)
  await from.deactivate()
  assert.deepEqual(column(await load(await start(folder)), 'In Progress'), ['First', 'Third', 'Second'])
})

test('a move that the command only claims to have saved is a failure', async () => {
  const folder = temporary()
  project(folder, 'one', ['First', 'Second'])
  // Stands before the real command: says yes to every edit and writes nothing.
  const bin = temporary()
  writeFileSync(join(bin, 'backlog'), `#!/bin/sh\ncase "$*" in *"task edit"*) echo Updated; exit 0;; esac\nexec "${command}" "$@"\n`, { mode: 0o755 })
  const path = process.env.PATH
  process.env.PATH = `${bin}:${path}`
  try {
    const from = await start(folder)
    const [first, second] = (await load(from)).cards
    const one = await from.request('task.reorder', { folder, project: null, taskId: first!.id, targetStatus: 'Done', orderedTaskIds: [first!.id] })
    assert.ok(!one.ok)
    assert.match(one.message, /was not saved: it is still in To Do/)
    const both = good(await from.request('task.move', { folder, project: null, taskIds: [first!.id, second!.id], targetStatus: 'Done' }))
    assert.deepEqual([both.changed, both.failures.length], [[], 2])
    assert.deepEqual(column(await load(from), 'To Do'), ['First', 'Second'])
  } finally {
    process.env.PATH = path
  }
})

test('a refused move changes nothing and says why', async () => {
  const folder = temporary()
  project(folder, 'one', ['First'])
  const from = await start(folder)
  const [card] = (await load(from)).cards
  const answer = await from.request('task.reorder', { folder, project: null, taskId: card.id, targetStatus: 'Nowhere', orderedTaskIds: [card.id] })
  assert.ok(!answer.ok)
  assert.match(answer.message, /Invalid status: Nowhere/)
  assert.deepEqual((await load(from)).cards, [card])

  const gone = await from.request('task.reorder', { folder, project: null, taskId: 'ONE-9', targetStatus: 'Done', orderedTaskIds: ['ONE-9'] })
  assert.ok(!gone.ok && gone.code === 'not-found')
})

test('finishes a task with open checks only after a yes', async () => {
  const folder = temporary()
  project(folder, 'one', ['First'])
  const from = await start(folder)
  const [card] = (await load(from)).cards
  backlog(folder, 'task', 'edit', card.id, '--ac', 'Works')
  const input = { folder, project: null, taskId: card.id, targetStatus: 'Done', orderedTaskIds: [card.id] }
  const answer = await from.request('task.reorder', input)
  assert.ok(!answer.ok && answer.code === 'incomplete')
  assert.equal(answer.message, 'Unchecked acceptance criteria: 1.')
  assert.deepEqual(column(await load(from), 'Done'), [])
  good(await from.request('task.reorder', { ...input, force: true }))
  assert.deepEqual(column(await load(from), 'Done'), ['First'])
})

test('moves several cards and names the ones that were refused', async () => {
  const folder = temporary()
  project(folder, 'one', ['First', 'Second'])
  const from = await start(folder)
  const [first, second] = (await load(from)).cards
  backlog(folder, 'task', 'edit', second.id, '--ac', 'Works')
  const answer = good(await from.request('task.move', { folder, project: null, taskIds: [first.id, second.id], targetStatus: 'Done' }))
  assert.deepEqual(answer.changed.map((card) => card.id), [first.id])
  assert.deepEqual(answer.failures.map((failure) => failure.taskId), [second.id])
  assert.equal(answer.incomplete, true)
})

test('reads a task, and never takes an ID for an option', async () => {
  const folder = temporary()
  project(folder, 'one', ['First'])
  const from = await start(folder)
  const [card] = (await load(from)).cards
  assert.equal(good(await from.request('task.view', { folder, project: null, id: card.id })).task.title, 'First')
  const odd = await from.request('task.view', { folder, project: null, id: '--help' })
  assert.ok(!odd.ok)
  assert.match(odd.message, /is not a task ID/)
})

test('tells the board when the command line changed a task', async () => {
  const folder = temporary()
  project(folder, 'one', ['First'])
  const from = await start(folder)
  await load(from)
  // A new watch can still report the files that were just written.
  await new Promise((resolve) => setTimeout(resolve, 500))
  const before = from.posts.length
  backlog(folder, 'task', 'create', 'Second')
  for (let tries = 0; tries < 50 && from.posts.length === before; tries++) await new Promise((resolve) => setTimeout(resolve, 100))
  assert.ok(from.posts.length > before)
  assert.equal(from.posts.at(-1)?.event, 'board.changed')
})

test('follows changes in every folder, not only in the open one', async () => {
  const root = temporary()
  const [garden, village] = [join(root, 'garden'), join(root, 'village')]
  project(garden, 'gar', ['Plant'])
  project(village, 'vil', [])
  project(join(village, 'mill'), 'mil', ['Grind'])
  backlog(village, 'workspace', 'add', 'mill')
  const from = await start([garden, village])
  for (const [open, changed] of [[garden, join(village, 'mill')], [village, garden]] as const) {
    await load(from, open === garden ? null : 'mill', open)
    await new Promise((resolve) => setTimeout(resolve, 500))
    const before = from.posts.length
    backlog(changed, 'task', 'create', 'Another')
    for (let tries = 0; tries < 50 && from.posts.length === before; tries++) await new Promise((resolve) => setTimeout(resolve, 100))
    assert.ok(from.posts.length > before, `a change in ${changed} was not seen`)
  }
  assert.deepEqual((await load(from)).projects.map((item) => item.openTasks), [2, 2])
})

test('goes on watching around a broken folder, and sees the repair', async () => {
  const village = temporary()
  const mill = join(village, 'mill')
  project(mill, 'mil', ['Grind'])
  project(village, 'vil', ['Meet'])
  const config = join(village, 'backlog/config.yml')
  const sound = readFileSync(config, 'utf8')
  const from = await start([village, mill])
  await load(from)
  const seen = async (change: () => void) => {
    await new Promise((resolve) => setTimeout(resolve, 500))
    const before = from.posts.length
    change()
    for (let tries = 0; tries < 30 && from.posts.length === before; tries++) await new Promise((resolve) => setTimeout(resolve, 100))
    return from.posts.length > before
  }
  assert.ok(await seen(() => writeFileSync(config, 'statuses: [unclosed\n')), 'the break')
  assert.equal((await load(from)).problems.length, 1)
  await load(from)
  assert.ok(await seen(() => backlog(mill, 'task', 'create', 'Another')), 'a change in the healthy board')
  await load(from)
  assert.ok(await seen(() => writeFileSync(config, sound)), 'the repair')
  assert.deepEqual((await load(from)).problems, [])
  // Another folder in its place is watched too.
  rmSync(mill, { recursive: true })
  await load(from)
  project(mill, 'mil', ['New'])
  await load(from)
  assert.ok(await seen(() => backlog(mill, 'task', 'create', 'Newer')), 'a change in the new folder')
})

test('finds the command as npm and as Bun install it, and says when there is none', async () => {
  const program = `backlog.md-${process.platform}-${process.arch}/backlog`
  for (const inside of [true, false]) {
    const root = temporary()
    const packages = join(root, 'lib/node_modules')
    const real = join(packages, inside ? 'backlog.md/node_modules' : '', program)
    for (const file of [real, join(packages, 'backlog.md/cli.js')]) {
      mkdirSync(dirname(file), { recursive: true })
      writeFileSync(file, '', { mode: 0o755 })
    }
    mkdirSync(join(root, 'bin'))
    symlinkSync('../lib/node_modules/backlog.md/cli.js', join(root, 'bin/backlog'))
    assert.equal(realpathSync(await findBacklog(join(root, 'bin'), [])), realpathSync(real))
  }
  await assert.rejects(findBacklog(temporary(), []), /was not found/)
})

test('says when Backlog.md is too old or too new', async () => {
  const folder = temporary()
  for (const [version, said] of [[2, /too old/], [4, /Update the plugin/]] as const) {
    const fake = join(folder, `backlog${version}`)
    writeFileSync(fake, `#!/bin/sh\necho '{"schemaVersion": ${version}, "tasks": []}'\n`, { mode: 0o755 })
    await assert.rejects(listCards(fake, folder, null), said)
  }
})

test('says what is wrong with the folder', async () => {
  const empty = temporary()
  const from = await start('')
  const none = await from.request('board.load', {})
  assert.ok(!none.ok && none.code === 'no-folder')
  await from.deactivate()
  const refused = await (await start(empty)).request('board.load', {})
  assert.ok(!refused.ok && refused.code === 'bad-folder')
  assert.match(refused.message, /no Backlog\.md board/)
})


test('is a side panel and a full page, and asks for nothing else', () => {
  const { contributes, capabilities, engines } = JSON.parse(readFileSync(new URL('../orca-plugin.json', import.meta.url), 'utf8'))
  // No tab, no command, no file type.
  assert.deepEqual(Object.keys(contributes), ['panels'])
  assert.deepEqual(contributes.panels.map(({ title, placement }: { title: string; placement?: string }) => [title, placement]), [['Backlog.md', undefined], ['Backlog.md', 'page']])
  assert.notDeepEqual(contributes.panels[1].icon, contributes.panels[0].icon)
  assert.deepEqual(capabilities, [{ kind: 'settings:own' }])
  assert.equal(engines.orca, '>=1.4.330')
  // Each page says where it is, as that decides what it remembers.
  for (const { entry, placement } of contributes.panels) {
    assert.match(readFileSync(new URL(`../${entry}`, import.meta.url), 'utf8'), new RegExp(`<html data-place="${placement ?? 'panel'}"`))
  }
})

test('the side panel and the page each keep a view of their own', async () => {
  const kept = new Map<string, string>([['panel-view', '{"folder":"/boards/garden","project":null}']])
  const open = (place: string) => savedView(kept, place)
  const map = { ...NO_FILTER, labels: ['map'] }
  // What the panel of an older version kept is still there, and the page starts without one.
  assert.deepEqual((await open('panel')).readView(), { folder: '/boards/garden', project: null })
  const page = await open('page')
  assert.deepEqual(page.readView(), {})
  page.keepView({ folder: '/boards/village', project: 'inn' })
  page.keepView({ filter: map })
  // Orca closes the page without a word; opened again it goes on there, and the panel where it was.
  assert.deepEqual((await open('panel')).readView(), { folder: '/boards/garden', project: null })
  assert.deepEqual((await open('page')).readView(), { folder: '/boards/village', project: 'inn', filter: map })
})

test('showing the board makes no file in the workspace', async () => {
  const workspace = temporary()
  project(workspace, 'ONE', ['First'])
  const files = () => readdirSync(workspace, { recursive: true }).map(String).sort()
  const before = files()
  const from = await start(workspace)
  const { board } = good(await from.request('board.load', {}))
  good(await from.request('task.view', { folder: workspace, project: board.project, id: board.cards[0]!.id }))
  assert.deepEqual(files(), before)
  assert.deepEqual(from.refusals, [])
})

test('colors states by their place, whatever they are called', () => {
  const hues = (...statuses: string[]) => statuses.map((status) => stateHue(status, statuses))
  const five = hues('Backlog', 'Ready', 'In Progress', 'In Review', 'Done')
  assert.deepEqual(five, [null, 255, 90, 303, 155])
  assert.deepEqual(hues('A', 'B', 'C', 'D', 'E'), five)
  assert.deepEqual(hues('To Do', 'In Progress', 'Done'), [null, 90, 155])
  assert.deepEqual(hues('Open', 'Closed'), [null, 155])
  assert.deepEqual(hues('All'), [155])
  // Up to seven states all differ, and none is close to the orange (52) and red (about 25) of warnings.
  const seven = hues('1', '2', '3', '4', '5', '6', '7')
  assert.equal(new Set(seven).size, 7)
  assert.ok(seven.every((hue) => hue === null || (hue >= 85 && hue <= 345)))
  assert.equal(hues('1', '2', '3', '4', '5', '6', '7', '8', '9').at(-1), 155)
  assert.equal(stateHue('in progress ', ['Backlog', 'In Progress', 'Done']), 90)
  assert.equal(stateHue('Unknown', ['Backlog', 'Done']), null)
})

test('counts the cards of each state for the progress bar, the finished ones first', () => {
  const statuses = ['To Do', 'In Progress', 'Done']
  const cards = ['Done', 'To Do', 'done ', 'In Progress', 'Lost', 'To Do', 'Done'].map((status) => ({ status }))
  assert.deepEqual(stateParts(cards, statuses), [
    { status: 'Done', count: 3 },
    { status: 'In Progress', count: 1 },
    { status: 'To Do', count: 2 },
    { status: null, count: 1 }
  ])
  // A state without cards has no piece.
  assert.deepEqual(stateParts([{ status: 'To Do' }], statuses), [{ status: 'To Do', count: 1 }])
  assert.deepEqual(stateParts([], statuses), [])
})

const hikes = [
  { id: 'T-1', title: 'Map for the night', labels: ['map', 'design'], priority: 'low' },
  { id: 'T-2', title: 'Huts on the map', labels: ['Map'], priority: 'high' },
  { id: 'T-12', title: 'Share a hike', labels: ['sharing'] },
  { id: 'T-20', title: 'Fix a crash', labels: [], priority: 'high' }
]
const kept = (filter: object) => applyFilter(hikes, { ...NO_FILTER, ...filter }).map((task) => task.id)

test('filters by text, labels and priority together', () => {
  assert.equal(applyFilter(hikes, NO_FILTER), hikes)
  assert.deepEqual(kept({ text: ' MAP the ' }), ['T-1', 'T-2'])
  assert.deepEqual(kept({ text: 't-2' }), ['T-2', 'T-20'])
  assert.deepEqual(kept({ labels: ['map', 'sharing'] }), ['T-1', 'T-2', 'T-12'])
  assert.deepEqual(kept({ priorities: ['High'] }), ['T-2', 'T-20'])
  assert.deepEqual(kept({ labels: ['map'], priorities: ['high'] }), ['T-2'])
  assert.deepEqual(kept({ text: 'nothing like it' }), [])
  assert.equal(countFilters({ text: ' ', labels: ['a', 'b'], priorities: ['High'] }), 3)
  assert.deepEqual(toggle(['Map'], 'map'), [])
})

test('offers what the cards have, and leaves out the rest', () => {
  assert.deepEqual(filterChoices(hikes, ['High', 'Medium', 'Low']), {
    labels: [{ value: 'map', count: 2 }, { value: 'design', count: 1 }, { value: 'sharing', count: 1 }],
    priorities: [{ value: 'High', count: 2 }, { value: 'Low', count: 1 }]
  })
  assert.deepEqual(filterChoices([hikes[2]!]).priorities, [])
})

test('another project keeps only the filters that exist there', () => {
  const filter = { text: 'hut', labels: ['map', 'sharing'], priorities: ['High', 'Low'] }
  assert.equal(fitFilter(filter, hikes), filter)
  assert.deepEqual(fitFilter(filter, [hikes[1]!]), { text: 'hut', labels: ['map'], priorities: ['High'] })
  assert.deepEqual(readFilter({ text: 3, labels: ['a', null] }), { text: '', labels: ['a'], priorities: [] })
  assert.deepEqual(readFilter(undefined), NO_FILTER)
})

test('a drop among filtered cards keeps the hidden cards in their places', () => {
  // Shown: b, d and the moved card. Hidden: a, c, e.
  const column = ['a', 'b', 'c', 'd', 'e']
  assert.deepEqual(wholeOrder(column, ['b', 'x', 'd'], 'x'), ['a', 'b', 'x', 'c', 'd', 'e'])
  assert.deepEqual(wholeOrder(column, ['x', 'b', 'd'], 'x'), ['a', 'x', 'b', 'c', 'd', 'e'])
  assert.deepEqual(wholeOrder(column, ['b', 'd', 'x'], 'x'), ['a', 'b', 'c', 'd', 'x', 'e'])
  assert.deepEqual(wholeOrder(column, ['x'], 'x'), ['a', 'b', 'c', 'd', 'e', 'x'])
  assert.deepEqual(wholeOrder(column, ['d', 'b'], 'd'), ['a', 'd', 'b', 'c', 'e'])
  // Three shown cards sorted anew share out their own places.
  assert.deepEqual(wholeOrder(column, ['e', 'c', 'a'], 'e'), ['e', 'b', 'c', 'd', 'a'])
  // Without a filter nothing changes.
  assert.deepEqual(wholeOrder(column, ['c', 'a', 'b', 'd', 'e'], 'c'), ['c', 'a', 'b', 'd', 'e'])
})

test('moves and sorts filtered cards in the files, with the hidden ones as they were', async () => {
  const folder = temporary()
  project(folder, 'one', ['a', 'b', 'c', 'd', 'e', 'x'])
  const from = await start(folder)
  const ids = Object.fromEntries((await load(from)).cards.map((card) => [card.title, card.id])) as Record<string, string>
  const order = async (status: string) => {
    const cards = (await load(from)).cards.filter((card) => card.status === status)
    return cards.sort((one, two) => (one.ordinal ?? 0) - (two.ordinal ?? 0)).map((card) => card.title).join('')
  }
  const drop = async (moved: string, shown: string, status: string) => {
    const column = [...(await order(status))].map((title) => ids[title] as string)
    const orderedTaskIds = wholeOrder(column, [...shown].map((title) => ids[title] as string), ids[moved] as string)
    good(await from.request('task.reorder', { folder, project: null, taskId: ids[moved] as string, targetStatus: status, orderedTaskIds }))
  }
  for (const title of 'abcde') await drop(title, `${await order('In Progress')}${title}`, 'In Progress')
  assert.equal(await order('In Progress'), 'abcde')
  await drop('x', 'bxd', 'In Progress')
  assert.equal(await order('In Progress'), 'abxcde')
  assert.match(cardFile(folder, ids.x as string), /^status: In Progress$/m)
  await drop('d', 'db', 'In Progress')
  assert.equal(await order('In Progress'), 'adbxce')
  await drop('e', 'eca', 'In Progress')
  assert.equal(await order('In Progress'), 'edbxca')
})

test('places cards as Backlog.md does', () => {
  const card = (id: string, ordinal?: number, status = 'A'): Card => ({ id, title: id, status, ordinal })
  const cards = [card('1', 1000), card('2', 2000), card('3', 3000, 'B')]
  assert.deepEqual(reorderEdits(cards, '3', 'A', ['1', '3', '2']), [{ id: '3', ordinal: 1500, status: 'A' }])
  // No room between the neighbours: the column is numbered again, the moved card first.
  const tight = [card('1', 1), card('2', 1), card('3', 5, 'B')]
  assert.deepEqual(reorderEdits(tight, '3', 'A', ['1', '3', '2']), [
    { id: '3', ordinal: 2000, status: 'A' },
    { id: '1', ordinal: 1000 },
    { id: '2', ordinal: 3000 }
  ])
  assert.deepEqual(moveEdits(cards, ['3'], 'A'), [{ id: '3', status: 'A', ordinal: 3000 }])
})

test('reads the config lines', () => {
  const config = parseConfig('Configuration:\n  projectName: Demo\n  statuses: [To Do, Done]\n  hideEmptyColumns: (not set)\n  taskPrefix: X (read-only)\n')
  assert.deepEqual(config.statuses, ['To Do', 'Done'])
  assert.equal(config.taskPrefix, 'X')
  assert.equal(config.hideEmptyColumns, false)
})
