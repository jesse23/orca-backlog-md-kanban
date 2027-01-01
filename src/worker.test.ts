// The worker against the real backlog command, on boards made in a temporary folder. Without the command these tests fail.
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, assert, mockHost, mountWorker, test, type TestWorker } from 'orca/testing'
import { findBacklog, listCards, parseConfig } from './cli'
import { placesOf, readFolders } from './folders'
import { moveEdits, reorderEdits } from './order'
import type { Answer, Board, Card } from './protocol'
import * as main from './worker'
import { applyFilter, countFilters, filterChoices, fitFilter, NO_FILTER, readFilter, toggle, wholeOrder } from '../web/filter'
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
async function start(folder: string, options: Parameters<typeof mockHost>[0] = {}): Promise<TestWorker> {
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

test('takes one folder per line, each only once', async () => {
  assert.deepEqual(readFolders(''), [])
  assert.deepEqual(readFolders('/boards/my garden, old'), [{ set: '/boards/my garden, old', folder: '/boards/my garden, old' }])
  const both = readFolders(' ~/garden \r\n\n/boards/bakery/\n/boards/bakery\n')
  assert.deepEqual(both.map((item) => item.set), ['~/garden', '/boards/bakery/'])
  assert.deepEqual(both.map((item) => item.folder), [join(homedir(), 'garden'), '/boards/bakery'])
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
  const from = await start([garden, village, join(village, 'mill')].join('\n'))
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
  const from = await start([gone, broken, 'bakery', garden].join('\n'))
  const board = await load(from, null, gone)
  assert.deepEqual([board.folder, column(board, 'To Do')], [garden, ['Plant']])
  assert.deepEqual(board.problems.map((problem) => problem.folder), [gone, broken, 'bakery'])
  const [first, second, third] = board.problems.map((problem) => problem.message)
  assert.match(first as string, /gone does not exist/)
  assert.match(second as string, /broken.*invalid value for "statuses"/)
  assert.match(third as string, /must be a full path .* this is bakery/)
  // Back again, and it loads without a change of the setting.
  project(gone, 'gon', ['Found'])
  assert.deepEqual(column(await load(from, null, gone), 'To Do'), ['Found'])

  await from.deactivate()
  const none = await (await start([broken, 'bakery'].join('\n'))).request('board.load', {})
  assert.ok(!none.ok)
  assert.match(none.message, /statuses[^]*\n.*bakery/)
  assert.equal(none.setting, [broken, 'bakery'].join('\n'))
})

test('moves a card only in its own board when two boards look the same', async () => {
  const root = temporary()
  const [north, south] = [join(root, 'north'), join(root, 'south')]
  for (const folder of [north, south]) project(folder, 'garden', ['First', 'Second'])
  const from = await start(`${north}\n${south}`)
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

test('touches no folder that is not in the setting', async () => {
  const root = temporary()
  const [garden, bakery] = [join(root, 'garden'), join(root, 'bakery')]
  project(garden, 'gar', ['Plant'])
  project(bakery, 'bak', ['Bake'])
  const from = await start(garden)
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
  const from = await start(`${garden}\n${village}`)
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
  const refused = await from.request('board.setFolder', { folder: empty })
  assert.ok(!refused.ok && refused.code === 'bad-folder')
  assert.deepEqual(from.host.data().settings, { folder: '' })
})

test('saves several folders only when each one holds a board', async () => {
  const root = temporary()
  const [garden, bakery, empty] = ['garden', 'bakery', 'empty'].map((name) => join(root, name)) as [string, string, string]
  project(garden, 'gar', ['Plant'])
  project(bakery, 'bak', ['Bake'])
  mkdirSync(empty)
  const from = await start('')
  const refused = await from.request('board.setFolder', { folder: `${garden}\n${empty}\n${root}/gone` })
  assert.ok(!refused.ok)
  assert.match(refused.message, /no Backlog\.md board in .*empty\.\n.*gone does not exist/)
  assert.deepEqual(from.host.data().settings, { folder: '' })
  good(await from.request('board.setFolder', { folder: `\n ${garden} \n\n${bakery}\n` }))
  assert.deepEqual(from.host.data().settings, { folder: `${garden}\n${bakery}` })
  assert.equal((await load(from)).projects.length, 2)
})

test('opens the tab in the focused workspace and keeps its file out of Git', async () => {
  const workspace = temporary()
  const row = { id: 'w', kind: 'folder', name: 'here', path: workspace, branch: null, hostId: 'local' }
  const results = {
    'workspace.readContext': { workspaceId: 'w', branch: '', displayName: 'here', terminals: [] },
    'workspace.list': { workspaces: [row], truncated: false },
    'editor.open': { opened: true }
  }
  const from = await start('', { results })
  assert.equal(await from.command('open'), 'The board is open in here.')
  await from.command('open')
  assert.deepEqual(from.host.callsOf('editor.open')[0], { workspaceId: 'w', path: '.backlog-md-kanban/Backlog.md Kanban' })
  assert.ok(existsSync(join(workspace, '.backlog-md-kanban/Backlog.md Kanban')))
  assert.match(readFileSync(join(workspace, '.backlog-md-kanban/.gitignore'), 'utf8'), /^\*$/m)
  assert.deepEqual(from.refusals, [])
})

test('titles the panel and the tab Backlog.md, without taking files of that name', () => {
  const { contributes } = JSON.parse(readFileSync(new URL('../orca-plugin.json', import.meta.url), 'utf8'))
  const [panel] = contributes.panels
  const [editor] = contributes.customEditors
  assert.equal(panel.title, 'Backlog.md')
  assert.equal(editor.title, 'Backlog.md')
  assert.deepEqual(editor.filenames, [main.TAB_FILE])
  assert.equal(editor.extensions, undefined)
  assert.notEqual(main.TAB_FILE.toLowerCase(), 'backlog.md')
})

test('showing the board in the side panel makes no tab and no folder', async () => {
  const workspace = temporary()
  project(workspace, 'ONE', ['First'])
  const row = { id: 'w', kind: 'folder', name: 'here', path: workspace, branch: null, hostId: 'local' }
  const results = {
    'workspace.readContext': { workspaceId: 'w', branch: '', displayName: 'here', terminals: [] },
    'workspace.list': { workspaces: [row], truncated: false },
    'editor.open': { opened: true }
  }
  const from = await start(workspace, { results })
  const { board } = good(await from.request('board.load', {}))
  good(await from.request('task.view', { folder: workspace, project: board.project, id: board.cards[0]!.id }))
  assert.equal(from.host.callsOf('editor.open').length, 0)
  assert.ok(!existsSync(join(workspace, '.backlog-md-kanban')))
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
