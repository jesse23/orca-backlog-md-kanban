# SPEC: The board

People who keep their tasks with Backlog.md, alone or with agents, see and move them in Orca: in the side panel beside their
work, or on a full page. The board is Backlog.md's own in both.

## Scenarios

### Showing the board

- **S1** A single project shows its states as columns and its tasks as cards, in Backlog.md's order.
  Test: `reads the columns and cards of a single project`
- **S2** A workspace shows one project at a time, with a list to pick from.
  Test: `reads one project of a workspace at a time`
- **S3** An opened card shows the whole task. An ID that looks like an option of the command is never taken for one.
  Test: `reads a task, and never takes an ID for an option`
- **S4** Showing the board needs no file in the workspace and makes none.
  Test: `showing the board makes no file in the workspace`
- **S5** The same board is a side panel and a full page, each with an icon in Orca. That of the page is its own, as
  Orca has the one of the panel in its navigation already, for workspaces. Back and Forward include the page.
  There is no tab, no command, and no permission but the plugin's own settings.
  Test: `is a side panel and a full page, and asks for nothing else`
  By hand: open the page with its icon, then another view, then press Back and Forward.
- **S25** The side panel and the page are both titled "Backlog.md". The plugin never opens a file that is really named so.
  Test: `is a side panel and a full page, and asks for nothing else`
- **S37** The side panel and the page each remember their own project, filter, open card and scroll position. Orca closes the page
  whenever one leaves it; opened again, it goes on where it was.
  Test: `the side panel and the page each keep a view of their own`
  By hand: set a project and a filter on the page and others in the panel, leave the page, open it again.
- **S38** Each of the two icons can be hidden in Orca itself and brought back. The plugin has no setting for it.
  By hand: as the README says under "Only the page, or only the panel".

### Several folders

- **S26** Each folder is a single project or a workspace. All their projects stand in one list to pick from. The one folder
  that an older version saved loads as it is.
  Test: `shows the projects of several folders in one list`
  Test: `loads the folder that an older version saved`
- **S27** A folder, or a project of a workspace, that is missing or broken is named above the board, with the whole reason. The
  others load.
  Test: `names the folder that failed and loads the others`
  Test: `names the project of a workspace that failed`
- **S28** When the open board fails, it stays as it was, with the reason above it, until another is picked. The list of boards
  goes on following changes. It keeps its cards too when its path is typed again, or when the one that was picked fails as well.
  Test: `keeps the open board when it fails, with a fresh list`
  By hand: rename the folder of the open board, then add its old path with the folder button: the cards stay.
- **S29** A card is opened and moved in the board it belongs to, also when another has the same name, prefix and card IDs.
  The list then says where each of them is.
  Test: `moves a card only in its own board when two boards look the same`
  Test: `tells projects of the same name apart by their folders`
- **S30** Only folders on the list are read or changed, whatever a page asks for.
  Test: `touches no folder that is not on the list`
- **S31** A button in the header adds a folder. It is saved only when it holds a board itself; if not, the form says why and keeps
  what was typed. The new board then shows. A folder that is there already is shown, not added twice.
  Test: `adds a folder only when it holds a board, and only once`
  Test: `adds folders that come at the same time one after the other`
  A folder inside a board is none of its own, and neither is a link to one.
  Test: `takes no folder inside a board for a board of its own`
- **S32** The same button opens the list of folders, each with a button that takes it off, also one that is missing or broken. A
  workspace goes as a whole. No file is touched. If its board was open, another one shows, or the first form.
  Test: `takes a folder off the list and leaves its files alone`
- **S33** The side panel and the page have the same list, and follow each other when it changes or a card is moved.
  Test: `tells the other view when the list of folders changes`
  Test: `tells the other view when a card was moved`
- **S34** Adding and removing works by keyboard, at 320 px, and when no folder loads.
  By hand: at 320 px, reach the button with Tab, add a folder with Enter, take one off with Space, close with Escape. Then
  rename all listed folders and reload: the form lists them, and they can be taken off.

- **S36** After an update the project that was open shows again, if it is still there. A kept view that is damaged, or from
  another version, never keeps the board from loading.
  Test: `shows the project that an older version had open`
  Test: `takes from a kept view only what it understands`
  Test: `sends Orca nothing that is not JSON`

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
- **S35** A broken folder keeps being watched, and so do the healthy boards inside it. When it is repaired, the board shows by
  itself.
  Test: `goes on watching around a broken folder, and sees the repair`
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
- **S23** Without a folder, the board asks for one. When none of the folders loads, it says why for each, and they can be
  taken off there.
  Test: `says what is wrong with the folder`

## Limits

- Tasks are moved, not created or edited.
- No milestones, documents, decisions or statistics.
- Cards don't show how many comments a task has: the command's list doesn't say.
- Mermaid diagrams show as their source.
- The page itself has no automatic tests in a browser. The worker, the filter and the colors have tests; the rest is by hand.
- Backlog.md 2.1 or newer, Orca 1.4.330 or newer.
