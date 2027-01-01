// What the page shows when its open board fails.
import { type Board, isAt } from "../src/protocol";

type Info = Omit<Board, "cards">;

/**
 * The open board `old`, when the worker answered with another one only because the open one fails: nobody picked that other
 * one. Everything around the board is fresh, and the open one stays in the list. Null when the answer is to be shown.
 */
export function keepOpenBoard(old: Info, next: Info): Info | null {
	const fails = next.problems.some((problem) => problem.folder === old.folder && (problem.project === undefined || problem.project === old.project));
	if (isAt(old, next) || !fails) return null;
	const own = (item: Info["projects"][number]) => item.folder === old.folder && item.id === old.project;
	const mine = old.projects.find(own);
	const projects = next.projects.some(own) || !mine ? next.projects : [...next.projects, mine];
	return { ...old, folders: next.folders, problems: next.problems, projects };
}
