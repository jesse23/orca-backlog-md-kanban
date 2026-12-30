// Takes the place of Backlog.md's contexts/BrowserAccessContext: the same hook, with a client that asks the plugin's worker.
import { createContext, type ReactNode, useContext, useMemo } from "react";
import type { BoardClient } from "../client";

const SECTIONS = { tasks: true, docs: false, decisions: false, milestones: false };
type Access = {
	canWrite: boolean;
	workspaceRecords: boolean;
	sections: typeof SECTIONS;
	projectId: string | undefined;
	apiClient: BoardClient;
};
const AccessContext = createContext<Access | null>(null);

export function BoardAccess({ client, canWrite, children }: { client: BoardClient; canWrite: boolean; children: ReactNode }) {
	const access = useMemo(
		() => ({ canWrite, workspaceRecords: false, sections: SECTIONS, projectId: undefined, apiClient: client }),
		[client, canWrite],
	);
	return <AccessContext.Provider value={access}>{children}</AccessContext.Provider>;
}

export function useBrowserAccess() {
	const access = useContext(AccessContext);
	if (!access) throw new Error("useBrowserAccess needs BoardAccess around it");
	return { ...access, canSearch: false };
}
