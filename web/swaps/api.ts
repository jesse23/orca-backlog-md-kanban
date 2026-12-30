// Takes the place of Backlog.md's lib/api: the error helpers its components use, without the HTTP client.
export class ApiError extends Error {
	constructor(message: string, public status?: number, public code?: string, public data?: unknown) {
		super(message);
		this.name = "ApiError";
	}
}
export class NetworkError extends Error {}
export const isCompletionConflict = (_error: unknown) => false;
export const isRecordChangedError = (_error: unknown) => false;
export const readMovedFailureState = (_error: unknown, _key?: string) => null;
export const readDemotionFailureCause = (_error: unknown) => null;
/** Only the workspace overview makes one, which the board never opens. */
export class ApiClient {
	constructor() {
		throw new Error("The board has no HTTP client.");
	}
}
