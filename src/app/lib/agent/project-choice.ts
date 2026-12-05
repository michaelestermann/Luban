/**
 * The open project of an editor mode that a switch should show: none when the mode has its live project (the page
 * shows it), else the last used one (after a restart the restored projects are not live yet). Opening the page
 * without a project would start a new one.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function projectToActivate(tabs: any, mode: string): string | null {
    if (!tabs || !['printing', 'laser', 'cnc'].includes(mode)) {
        return null;
    }
    const live = tabs.activeDocByHead?.[mode];
    if (live && tabs.documents[live]) {
        return null;
    }
    const candidates = tabs.order.map((id) => tabs.documents[id]).filter((meta) => meta && meta.headType === mode);
    candidates.sort((a, b) => (b.lastActiveAt || 0) - (a.lastActiveAt || 0));
    return candidates[0]?.id || null;
}
