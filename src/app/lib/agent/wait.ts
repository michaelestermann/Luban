export interface StoreLike<S> {
    getState: () => S;
    subscribe: (listener: () => void) => () => void;
}

/** Resolves with the first state (now or later) for which `predicate` returns a value other than undefined. */
export async function waitFor<S, T>(store: StoreLike<S>, predicate: (state: S) => T | undefined, timeoutMs: number, what: string): Promise<T> {
    const now = predicate(store.getState());
    if (now !== undefined) {
        return now;
    }
    return new Promise<T>((resolve, reject) => {
        let unsubscribe = () => undefined;
        const timer = setTimeout(() => {
            unsubscribe();
            reject(new Error(`Timed out after ${Math.round(timeoutMs / 1000)} s waiting for ${what}.`));
        }, timeoutMs);
        unsubscribe = store.subscribe(() => {
            const value = predicate(store.getState());
            if (value !== undefined) {
                clearTimeout(timer);
                unsubscribe();
                resolve(value);
            }
        });
    });
}
