// The sidebar panel: a button that opens the board in a tab.
import { atom, Button, Callout, plugin, read, set, Stack, Text } from 'orca'

const problem = atom<string | null>(null)
const busy = atom(false)

async function open(): Promise<void> {
  set(busy, true)
  const answer = await plugin.request('board.open').catch((error: Error) => ({ ok: false as const, message: error.message }))
  set(problem, answer.ok ? null : answer.message)
  set(busy, false)
}

export default function Panel() {
  const message = read(problem)
  return (
    <Stack gap="md">
      <Button onPress={open} disabled={read(busy)}>
        Open board
      </Button>
      {message === null ? null : <Callout tone="danger">{message}</Callout>}
      <Text muted size="xs">
        The board opens as a tab of this workspace. Its folder is set in Settings, under Plugins.
      </Text>
    </Stack>
  )
}
