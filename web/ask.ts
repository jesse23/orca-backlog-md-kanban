// The one way from the page to the worker.
import type { Requests } from "../src/protocol";

/**
 * Orca refuses a whole request when anything in it is not JSON, and a field that is `undefined` is not. TypeScript lets
 * such a field through where it may be left out, so here it is left out for sure.
 */
export const askWorker = <K extends keyof Requests & string>(name: K, input: Requests[K]["input"], options?: { timeoutMs?: number }): Promise<Requests[K]["output"]> =>
	orca.plugin.request(name, JSON.parse(JSON.stringify(input)), options) as Promise<Requests[K]["output"]>;

/** Whether Orca refused the request itself, so that the same one can never work. */
export const isRefused = (error: unknown) => (error as { code?: unknown } | null)?.code === "invalid_params";
