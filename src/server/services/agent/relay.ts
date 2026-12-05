export interface HostSocket {
    id: string;
    emit: (event: string, payload: unknown) => void;
}

interface Pending {
    resolve: (value: unknown) => void;
    reject: (error: Error) => void;
    timer: ReturnType<typeof setTimeout>;
}

export const DEFAULT_CALL_TIMEOUT_MS = 15 * 60 * 1000;

/** Forwards agent calls to the renderer that hosts the command registry and pairs its results with them. */
export function createRelay() {
    let host: HostSocket | null = null;
    let nextId = 1;
    const pending = new Map<number, Pending>();

    const failAll = (message: string) => {
        pending.forEach(({ reject, timer }) => {
            clearTimeout(timer);
            reject(new Error(message));
        });
        pending.clear();
    };

    return {
        setHost(socket: HostSocket) {
            if (host && host.id !== socket.id) {
                failAll('Luban reloaded or closed while the command ran.');
            }
            host = socket;
        },

        hasHost() {
            return !!host;
        },

        hostGone(socketId: string) {
            if (host && host.id === socketId) {
                host = null;
                failAll('Luban reloaded or closed while the command ran.');
            }
        },

        async call(method: string, params: unknown, timeoutMs = DEFAULT_CALL_TIMEOUT_MS): Promise<unknown> {
            if (!host) {
                throw new Error('Luban is still starting (its window is not ready). Try again in a few seconds.');
            }
            const id = nextId++;
            return new Promise((resolve, reject) => {
                const timer = setTimeout(() => {
                    pending.delete(id);
                    reject(new Error(`${method} did not finish within ${Math.round(timeoutMs / 1000)} s.`));
                }, timeoutMs);
                pending.set(id, { resolve, reject, timer });
                host.emit('agent:call', { id, method, params });
            });
        },

        result({ id, result, error }: { id: number; result?: unknown; error?: string }) {
            const entry = pending.get(id);
            if (!entry) {
                return;
            }
            pending.delete(id);
            clearTimeout(entry.timer);
            if (error) {
                entry.reject(new Error(error));
            } else {
                entry.resolve(result);
            }
        }
    };
}

export type Relay = ReturnType<typeof createRelay>;
