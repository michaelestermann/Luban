import socketController from '../socket-controller';
import { machineStore } from '../../store/local-storage';
import { registerAppCommands, statusOf } from './commands/app';
import { registerPrintingCommands } from './commands/printing';
import { AgentPolicy, checkAccess, DEFAULT_POLICY, OFF_MESSAGE } from './policy';
import { CommandRegistry } from './registry';

const POLICY_KEY = 'agent.policy';

export function getAgentPolicy(): AgentPolicy {
    return { ...DEFAULT_POLICY, ...(machineStore.get(POLICY_KEY) || {}) };
}

export function setAgentPolicy(policy: Partial<AgentPolicy>): AgentPolicy {
    const next = { ...getAgentPolicy(), ...policy };
    machineStore.set(POLICY_KEY, next);
    return next;
}

interface BatchStep { id: string; params?: Record<string, unknown> }

export const registry = new CommandRegistry();

/**
 * The renderer side of the AI agent channel: runs the commands luban-mcp sends (through the backend relay) after
 * checking them against the access policy, and adds the app status to every reply.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function startAgentHost(store: any): void {
    registerAppCommands(registry, store);
    registerPrintingCommands(registry, store);

    const guarded = async (id: string, params: unknown) => {
        const def = registry.get(id);
        if (!def) {
            return registry.call(id, params);
        }
        const policy = getAgentPolicy();
        const access = checkAccess(policy.level, def.cls, policy.mode);
        if (!access.allowed) {
            throw new Error(access.reason);
        }
        if (access.needsApproval) {
            throw new Error(`${id} controls the machine and needs your approval, which this Luban version cannot ask for yet.`);
        }
        return registry.call(id, params);
    };

    const methods: Record<string, (params) => Promise<unknown>> = {
        policy: async () => getAgentPolicy(),
        find: async ({ query, limit }) => {
            if (!checkAccess(getAgentPolicy().level, 'read', 'ask').allowed) {
                throw new Error(OFF_MESSAGE);
            }
            return registry.find(query, limit);
        },
        call: async ({ id, params }) => guarded(id, params),
        batch: async ({ steps }: { steps: BatchStep[] }) => {
            const results = [];
            for (let i = 0; i < steps.length; i++) {
                try {
                    results.push({ id: steps[i].id, result: await guarded(steps[i].id, steps[i].params) });
                } catch (e) {
                    return { completed: results, failed: { index: i, id: steps[i].id, error: e.message } };
                }
            }
            return { completed: results };
        }
    };

    socketController.on('agent:call', async ({ id, method, params }) => {
        const handler = methods[method];
        let reply;
        try {
            if (!handler) {
                throw new Error(`Unknown agent method "${method}"`);
            }
            const result = await handler(params || {});
            reply = { id, result: { result, context: statusOf(store.getState()) } };
        } catch (e) {
            reply = { id, error: e?.message || String(e) };
        }
        socketController.emit('agent:host:result', reply);
    });

    const register = () => socketController.emit('agent:host:register');
    socketController.on('startup', register);
    if (socketController.connected) {
        register();
    }
}
