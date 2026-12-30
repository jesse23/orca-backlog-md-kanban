import { assert, mockHost, mount, test } from 'orca/testing'
import * as panel from './panel'

test('opens the board, and says why when it cannot', async () => {
  let answer: unknown = { ok: false, code: 'failed', message: 'Open a workspace in Orca first.' }
  const host = mockHost({ requests: { 'board.open': () => answer } as never })
  const view = await mount(panel, { host })
  await view.press({ text: 'Open board' })
  assert.ok(view.find({ text: /Open a workspace/ }))
  answer = { ok: true, workspace: 'here' }
  await view.press({ text: 'Open board' })
  assert.equal(view.find({ text: /Open a workspace/ }), null)
  assert.deepEqual(view.errors, [])
  await view.unmount()
})
