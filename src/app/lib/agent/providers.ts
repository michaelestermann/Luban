/** Functions mounted UI parts lend to agent commands (e.g. the print thumbnail renderer of the output panel). */
type Provider = (...args: unknown[]) => unknown;

const providers: Map<string, Provider> = new Map();

export const agentProviders = {
    set(key: string, fn: Provider): () => void {
        providers.set(key, fn);
        return () => {
            if (providers.get(key) === fn) {
                providers.delete(key);
            }
        };
    },
    get(key: string): Provider | undefined {
        return providers.get(key);
    }
};
