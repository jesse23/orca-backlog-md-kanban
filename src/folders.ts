// The board folders of the setting: how its text is read, and how projects from several folders are told apart.
import { realpath, stat } from 'node:fs/promises'
import { homedir } from 'node:os'
import { isAbsolute, resolve } from 'node:path'
import { BoardError } from './cli'

/** `set` is what the person wrote, `folder` the full path. */
export type Folder = { set: string; folder: string }

/** One folder per line. Empty lines and a folder named twice don't count. */
export function readFolders(text: string): Folder[] {
  const folders = new Map<string, Folder>()
  for (const line of text.split(/[\r\n]+/)) {
    const set = line.trim()
    if (!set) continue
    const full = set.replace(/^~(?=$|[\\/])/, homedir())
    // One that is no full path stays as it is, for checkFolder to refuse.
    const folder = isAbsolute(full) ? resolve(full) : full
    if (!folders.has(folder)) folders.set(folder, { set, folder })
  }
  return [...folders.values()]
}

export async function checkFolder({ set, folder }: Folder): Promise<void> {
  if (!isAbsolute(folder)) throw new BoardError('bad-folder', `A board folder must be a full path or start with ~/, and this is ${set}.`)
  if (!(await stat(folder).then((entry) => entry.isDirectory(), () => false))) {
    throw new BoardError('bad-folder', `The board folder ${set} does not exist.`)
  }
}

/** The reason, with the folder in front unless it names it already. */
export const naming = ({ set, folder }: Folder, message: string) =>
  message.includes(set) || message.includes(folder) ? message : `${set}: ${message}`

/** A project may be listed by itself and in a workspace too. The first one stays. */
export async function withoutRepeats<T extends { path: string }>(projects: T[]): Promise<T[]> {
  const real = await Promise.all(projects.map((item) => realpath(item.path).catch(() => item.path)))
  return projects.filter((_, index) => real.indexOf(real[index] as string) === index)
}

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
