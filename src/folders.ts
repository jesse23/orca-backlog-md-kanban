// The list of board folders: how it is kept, what counts as one, and how projects from several folders are told apart.
import { access, realpath, stat } from 'node:fs/promises'
import { homedir } from 'node:os'
import { dirname, isAbsolute, join, resolve } from 'node:path'
import { BoardError } from './cli'
import type { ListedFolder } from './protocol'

export function toFolder(text: string): ListedFolder {
  const set = text.trim()
  const full = set.replace(/^~(?=$|[\\/])/, homedir())
  // One that is no full path stays as it is, for checkFolder to refuse.
  return { set, folder: isAbsolute(full) ? resolve(full) : full }
}

/** The kept value: a list, or the text with one folder that older versions saved. */
export function readFolders(kept: unknown): ListedFolder[] {
  const texts = (Array.isArray(kept) ? kept : [kept]).filter((item): item is string => typeof item === 'string' && item.trim() !== '')
  const folders = texts.map(toFolder)
  return folders.filter((item, index) => folders.findIndex((other) => other.folder === item.folder) === index)
}

export async function checkFolder({ set, folder }: ListedFolder): Promise<void> {
  if (!isAbsolute(folder)) throw new BoardError('bad-folder', `A board folder must be a full path or start with ~/, and this is ${set}.`)
  if (!(await stat(folder).then((entry) => entry.isDirectory(), () => false))) {
    throw new BoardError('bad-folder', `The board folder ${set} does not exist.`)
  }
}

/** The files that make a folder a board of its own. */
const CONFIGS = ['backlog.config.yml', 'backlog/config.yml', 'backlog/config.yaml', '.backlog/config.yml', '.backlog/config.yaml', 'backlog.json']
const exists = (path: string) => access(path).then(() => true, () => false)

/** The first of `folder` and the folders above it that fits. */
async function upwards(folder: string, fits: (at: string) => Promise<boolean>): Promise<string | undefined> {
  for (let at = folder; ; at = dirname(at)) {
    if (await fits(at)) return at
    if (dirname(at) === at) return undefined
  }
}

/**
 * The folder whose board `backlog` finds from `folder`: itself or one above it. Itself too when none is found. The command
 * runs in the real folder, so for a link the folders above its target count, not those above the link.
 */
export async function boardRoot(folder: string): Promise<string> {
  const root = await upwards(await realPath(folder), async (at) => (await Promise.all(CONFIGS.map((name) => exists(join(at, name))))).includes(true))
  // In the words of the person, as long as their path leads through it.
  return root === undefined ? folder : ((await upwards(folder, async (at) => (await realPath(at)) === root)) ?? root)
}

/** The reason, with the folder in front unless it names it already. */
export const naming = ({ set, folder }: ListedFolder, message: string) =>
  message.includes(set) || message.includes(folder) ? message : `${set}: ${message}`

/** A project may be listed by itself and in a workspace too. The first one stays. */
export async function withoutRepeats<T extends { path: string }>(projects: T[]): Promise<T[]> {
  const real = await Promise.all(projects.map((item) => realPath(item.path)))
  return projects.filter((_, index) => real.indexOf(real[index] as string) === index)
}

export const realPath = (path: string) => realpath(path).catch(() => path)

/** For each project that shares its name: as much of the end of its path as tells it from the others. */
export function placesOf(projects: { name: string; path: string }[]): (string | undefined)[] {
  const named = (item: { name: string }) => item.name.trim().toLowerCase()
  const parts = projects.map((item) => item.path.split(/[\\/]/).filter(Boolean))
  return projects.map((item, index) => {
    const others = parts.filter((_, other) => other !== index && named(projects[other] as { name: string }) === named(item))
    if (!others.length) return undefined
    const own = parts[index] as string[]
    const end = (path: string[], count: number) => path.slice(-count).join('/')
    let count = 1
    while (count < own.length && others.some((other) => end(other, count) === end(own, count))) count++
    return end(own, count)
  })
}
