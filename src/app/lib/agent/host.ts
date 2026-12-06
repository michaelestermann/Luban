import React from 'react';

import confirm from '../confirm';
import i18n from '../i18n';
import socketController from '../socket-controller';
import { machineStore } from '../../store/local-storage';
import { APPROVAL_TTL_MS, createApprovals } from './approvals';
import { registerAppCommands, statusOf } from './commands/app';
import { registerCncCommands } from './commands/cnc';
import { registerLaserCommands } from './commands/laser';
import { registerMachineControlCommands } from './commands/machine-control';
import { registerMachineCommands } from './commands/machine';
import { registerPrintingCommands } from './commands/printing';
import { registerProjectCommands } from './commands/project';
import { AgentPolicy, checkAccess, DEFAULT_POLICY, OFF_MESSAGE } from './policy';
import { CommandRegistry } from './registry';
import { pollFor } from './wait';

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
const approvals = createApprovals();

/** The summary as a list: one item per step ("• " lines), its further lines as details below it. */
const approvalBody = (summary: string) => {
    const steps: string[][] = [];
    for (const line of summary.split('\n')) {
        if (line.startsWith('• ') || !steps.length) {
            steps.push([line.replace(/^• /, '')]);
        } else {
            steps[steps.length - 1].push(line);
        }
    }
    const h = React.createElement;
    return h('div', { style: { maxWidth: 440 } }, steps.map(([title, ...details], i) => h('div', { key: i, className: i ? 'margin-top-12' : undefined },
        h('div', { style: steps.length > 1 ? { paddingLeft: 12, textIndent: -12 } : { fontWeight: 500 } }, steps.length > 1 ? `• ${title}` : title),
        details.map((detail, j) => h('div', { key: j, style: { paddingLeft: steps.length > 1 ? 12 : 0, color: '#545659' } }, detail)))));
};

/**
 * The renderer side of the AI agent channel: runs the commands luban-mcp sends (through the backend relay) after
 * checking them against the access policy, and adds the app status to every reply.
 *
 * Under "Ask first" an execute command (or a batch holding one) first answers `{ needsApproval: { token, summary } }`.
 * luban-mcp asks the user (MCP elicitation, else `approval.dialog` here), grants the token and calls again with it.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function startAgentHost(store: any): void {
    registerAppCommands(registry, store);
    registerPrintingCommands(registry, store);
    registerLaserCommands(registry, store);
    registerCncCommands(registry, store);
    registerProjectCommands(registry, store);
    registerMachineControlCommands(registry, store);
    registerMachineCommands(registry, store);

    const accessFor = (id: string) => {
        const def = registry.get(id);
        if (!def) {
            // unknown ids fail in registry.call with a lookup hint
            return { allowed: true, needsApproval: false };
        }
        const policy = getAgentPolicy();
        const access = checkAccess(policy.level, def.cls, policy.mode);
        if (!access.allowed) {
            throw new Error(access.reason);
        }
        return access;
    };

    const summaryOf = (id: string, params: unknown, before: BatchStep[] = []): string => {
        const def = registry.get(id);
        return def?.approvalSummary ? def.approvalSummary(params as Record<string, unknown>, store.getState(), before) : `${def?.label || id}`;
    };

    const precheck = (id: string, params: unknown, before: BatchStep[] = []) => {
        registry.get(id)?.precheck?.(params as Record<string, unknown>, store.getState(), before);
    };

    const call = async (id: string, params: unknown = {}, approvalToken?: string) => {
        const access = accessFor(id);
        if (access.needsApproval && !approvals.consume(approvalToken, id, params)) {
            precheck(id, params);
            return { needsApproval: approvals.request(id, params, summaryOf(id, params)) };
        }
        return registry.call(id, params, { approved: access.needsApproval });
    };

    const batch = async (steps: BatchStep[], approvalToken?: string) => {
        const asking = steps.filter((step) => accessFor(step.id).needsApproval);
        if (asking.length && !approvals.consume(approvalToken, 'batch', steps)) {
            for (let i = 0; i < steps.length; i++) {
                try {
                    precheck(steps[i].id, steps[i].params || {}, steps.slice(0, i));
                } catch (e) {
                    return { completed: [], failed: { index: i, id: steps[i].id, error: e.message } };
                }
            }
            const summary = asking.map((step) => `• ${summaryOf(step.id, step.params || {}, steps.slice(0, steps.indexOf(step)))}`).join('\n');
            return { needsApproval: approvals.request('batch', steps, summary) };
        }
        const results = [];
        for (let i = 0; i < steps.length; i++) {
            try {
                results.push({ id: steps[i].id, result: await registry.call(steps[i].id, steps[i].params || {}, { approved: asking.length > 0 }) });
            } catch (e) {
                return { completed: results, failed: { index: i, id: steps[i].id, error: e.message } };
            }
        }
        return { completed: results };
    };

    const methods: Record<string, (params) => Promise<unknown>> = {
        policy: async () => getAgentPolicy(),
        find: async ({ query, limit }) => {
            if (!checkAccess(getAgentPolicy().level, 'read', 'ask').allowed) {
                throw new Error(OFF_MESSAGE);
            }
            return registry.find(query, limit);
        },
        call: async ({ id, params, approvalToken }) => call(id, params, approvalToken),
        batch: async ({ steps, approvalToken }) => batch(steps, approvalToken),
        // the user agreed in the AI client (MCP elicitation)
        'approval.grant': async ({ token }) => ({ granted: approvals.grant(token) }),
        'approval.decline': async ({ token }) => {
            approvals.decline(token);
            return { declined: true };
        },
        // the AI client cannot ask: Luban asks itself (bringing a hidden window forward)
        'approval.dialog': async ({ token }) => {
            const summary = approvals.summaryOf(token);
            if (!summary) {
                throw new Error('This approval request expired. Run the command again.');
            }
            const { ipcRenderer } = window.require('electron');
            ipcRenderer.send('agent:show-window');
            // the dialog closes by itself when the request expires unanswered
            let expired = false;
            const dismissWhen = pollFor(() => (approvals.summaryOf(token) ? undefined : true), APPROVAL_TTL_MS + 5000, 'the approval', 1000)
                .then(() => {
                    expired = true;
                })
                .catch(() => undefined);
            const approved = await confirm({
                title: i18n._('key-Agent/Approval-Allow the AI assistant to control the machine?'),
                body: approvalBody(summary),
                // the dialog takes the focus from whatever the user is typing in: only a click on OK allows the job
                btnCancel: { isDefault: true },
                dismissWhen
            });
            if (approved) {
                approvals.grant(token);
            } else {
                approvals.decline(token);
            }
            return { approved: approved && !expired, ...(expired ? { expired: true } : {}) };
        }
    };

    let rendering = false;
    socketController.on('agent:call', async ({ id, method, params }) => {
        if (!rendering) {
            rendering = true;
            window.require('electron').ipcRenderer.send('agent:keep-rendering');
        }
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
