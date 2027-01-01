# SPEC: The board

People who keep their tasks with Backlog.md, alone or with agents, see and move them in Orca, beside their work. The board is
Backlog.md's own, in Orca's side panel or in a tab.

## Scenarios

### Showing the board

- **S1** A single project shows its states as columns and its tasks as cards, in Backlog.md's order.
  Test: `reads the columns and cards of a single project`
- **S2** A workspace shows one project at a time, with a list to pick from.
  Test: `reads one project of a workspace at a time`
- **S3** An opened card shows the whole task. An ID that looks like an option of the command is never taken for one.
  Test: `reads a task, and never takes an ID for an option`
- **S4** The side panel needs no file and makes none.
  Test: `showing the board in the side panel makes no tab and no folder`
- **S5** The command opens the board in a tab of the focused workspace. Its empty file stays out of Git.
  Test: `opens the tab in the focused workspace and keeps its file out of Git`
- **S25** The side panel and the tab are both titled "Backlog.md". The plugin never opens a file that is really named so.
  Test: `titles the panel and the tab Backlog.md, without taking files of that name`

### Several folders

- **S26** The setting takes one folder per line, each a single project or a workspace. All their projects stand in one list
  to pick from. A setting with one folder works as it always did.
  Test: `shows the projects of several folders in one list`
  Test: `takes one folder per line, each only once`
- **S27** A folder that is missing or broken is named above the board, with the reason. The others load.
  Test: `names the folder that failed and loads the others`
- **S28** When the folder of the open board fails, that board stays as it was, with the reason above it, until another is picked.
  By hand: with two folders, rename the open one; within a minute the reason shows and the cards stay. Name it back; the reason goes.
- **S29** A card is opened and moved in the board it belongs to, also when another has the same name, prefix and card IDs.
  The list then says where each of them is.
  Test: `moves a card only in its own board when two boards look the same`
  Test: `tells projects of the same name apart by their folders`
- **S30** Only folders of the setting are read or changed, whatever a page asks for.
  Test: `touches no folder that is not in the setting`

### Moving cards

- **S6** A dropped card gets its new state and place in its file, by the rules of Backlog.md.
  Test: `moves a card to its place in another column`
  Test: `places cards as Backlog.md does`
- **S7** A card shows in its new place only when it is there in the files. A command that only claims to have saved is a failure.
  Test: `a move that the command only claims to have saved is a failure`
- **S8** A refused move changes nothing, and the board says why.
  Test: `a refused move changes nothing and says why`
- **S9** A task with open checks is finished only after a yes.
  Test: `finishes a task with open checks only after a yes`
- **S10** Several selected cards move together, and the board names those that were refused.
  Test: `moves several cards and names the ones that were refused`
- **S11** In a narrow panel the columns scroll while a card is held near the edge.
  By hand: in a panel of about 400 px, drag a card to the right edge and wait; the next columns come into view.

### Following changes

- **S12** A change by the command line, an agent or an editor shows by itself, within a second.
  This holds for every loaded folder, so the counts in the list of projects follow too.
  Test: `tells the board when the command line changed a task`
  Test: `follows changes in every folder, not only in the open one`
- **S13** A panel that was hidden is up to date when it is shown again, however long that was.
  By hand: hide the panel for more than three minutes, create a task with `backlog`, show the panel; the task is there.

### Filtering

- **S14** Text, labels and priorities narrow the board together.
  Test: `filters by text, labels and priority together`
- **S15** The filter offers only what the cards have, with counts.
  Test: `offers what the cards have, and leaves out the rest`
- **S16** Another project keeps only those filters that exist there.
  Test: `another project keeps only the filters that exist there`
- **S17** A drop among filtered cards leaves the hidden cards in their order.
  Test: `a drop among filtered cards keeps the hidden cards in their places`
  Test: `moves and sorts filtered cards in the files, with the hidden ones as they were`

### Look

- **S18** A state takes its color from its place in the workflow, whatever it is called: none for the first, green for the last.
  Test: `colors states by their place, whatever they are called`
- **S19** Priorities have a color by the bars they fill: a soft red, yellow and blue from high to low, with medium
  lighter than high. On finished cards they are plain.
  By hand: compare cards of each priority in a middle column with those in the last column.
- **S20** The board follows Orca's theme at once.
  By hand: change Orca's theme with the board open, to a dark and a light one.

- **S24** The progress bar has a piece for each state, in its color and as wide as its share, finished cards first. A filter
  doesn't change it. In a narrow panel it runs along the lower edge of the header.
  Test: `counts the cards of each state for the progress bar, the finished ones first`

### When something is missing

- **S21** Without the `backlog` command the board says how to get it. It finds the command where npm and Bun put it.
  Test: `finds the command as npm and as Bun install it, and says when there is none`
- **S22** A version of Backlog.md that answers in another format is named, with what to do.
  Test: `says when Backlog.md is too old or too new`
- **S23** Without a folder, or when none of them holds a board, the board says so and asks for them, one per line, starting
  from what is set. It saves them only when each one holds a board.
  Test: `says what is wrong with the folder`
  Test: `saves several folders only when each one holds a board`

## Limits

- Tasks are moved, not created or edited.
- No milestones, documents, decisions or statistics.
- Cards don't show how many comments a task has: the command's list doesn't say.
- Mermaid diagrams show as their source.
- The page itself has no automatic tests in a browser. The worker, the filter and the colors have tests; the rest is by hand.
- Backlog.md 2.1 or newer, Orca 1.4.291 or newer.
