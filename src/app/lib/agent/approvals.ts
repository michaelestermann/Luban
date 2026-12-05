export interface ApprovalRequest {
    token: string;
    commandId: string;
    summary: string;
}

interface Pending {
    commandId: string;
    paramsKey: string;
    summary: string;
    expiresAt: number;
    granted: boolean;
}

export const APPROVAL_TTL_MS = 5 * 60 * 1000;

const keyOf = (params: unknown) => JSON.stringify(params ?? {});

const randomToken = () => {
    const bytes = new Uint8Array(16);
    (globalThis.crypto || window.crypto).getRandomValues(bytes);
    return Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
};

/**
 * Approvals for execute commands under "Ask first": a request is bound to the exact command and params, is granted
 * once the user agreed (in the AI client or in Luban's dialog), and is used up by the one call it was made for.
 */
export function createApprovals(now: () => number = Date.now, makeToken: () => string = randomToken) {
    const pending = new Map<string, Pending>();

    const sweep = () => {
        const t = now();
        pending.forEach((entry, token) => {
            if (entry.expiresAt <= t) {
                pending.delete(token);
            }
        });
    };

    return {
        request(commandId: string, params: unknown, summary: string): ApprovalRequest {
            sweep();
            const token = makeToken();
            pending.set(token, { commandId, paramsKey: keyOf(params), summary, expiresAt: now() + APPROVAL_TTL_MS, granted: false });
            return { token, commandId, summary };
        },

        summaryOf(token: string): string | null {
            sweep();
            return pending.get(token)?.summary ?? null;
        },

        grant(token: string): boolean {
            sweep();
            const entry = pending.get(token);
            if (!entry) {
                return false;
            }
            entry.granted = true;
            return true;
        },

        decline(token: string): void {
            pending.delete(token);
        },

        /** True (and the approval is used up) when `token` was granted for exactly this command and params. */
        consume(token: string | undefined, commandId: string, params: unknown): boolean {
            sweep();
            const entry = token ? pending.get(token) : undefined;
            if (!entry || !entry.granted || entry.commandId !== commandId || entry.paramsKey !== keyOf(params)) {
                return false;
            }
            pending.delete(token);
            return true;
        }
    };
}

export type Approvals = ReturnType<typeof createApprovals>;
