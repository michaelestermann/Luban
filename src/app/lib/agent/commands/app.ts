import tabsActions from '../../../flux/project/actions-tabs';
import { documentDisplayName } from '../../../flux/project/tabs-model';
import i18n from '../../i18n';
import type { CommandRegistry } from '../registry';
import type { StoreLike } from '../wait';
import { projectToActivate } from '../project-choice';
import { waitFor } from '../wait';

export type Mode = 'printing' | 'laser' | 'cnc' | 'workspace' | 'home';
const MODES: Mode[] = ['printing', 'laser', 'cnc', 'workspace'];

export function currentMode(): Mode {
    const route = (window.location.hash || '').replace(/^#\/?/, '').split(/[/?]/)[0];
    return (MODES as string[]).includes(route) ? route as Mode : 'home';
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function statusOf(state: any) {
    const machine = state.machine || {};
    const workspace = state.workspace || {};
    const modelGroup = state.printing?.modelGroup;
    const selected = modelGroup?.selectedModelArray || [];
    return {
        mode: currentMode(),
        machine: machine.activeMachine ? { name: machine.activeMachine.fullName, id: machine.activeMachine.identifier } : null,
        toolHead: machine.toolHead || null,
        connection: {
            connected: !!workspace.isConnected,
            machine: workspace.machineIdentifier || null,
            type: workspace.connectionType || null,
            workflowStatus: workspace.workflowStatus || null
        },
        selection: selected.map((model) => model.modelName)
    };
}

export const hashHistory = {
    get location() {
        return { pathname: `/${currentMode()}` };
    },
    push: (to: string | { pathname: string }) => {
        window.location.hash = `#${typeof to === 'string' ? to : to.pathname}`;
    }
};

export async function switchMode(store: StoreLike<unknown>, mode: Mode): Promise<void> {
    if (currentMode() === mode) {
        return;
    }
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const full = store as any;
    const reuse = projectToActivate(full.getState().project?.tabs, mode);
    if (reuse && full.dispatch) {
        await full.dispatch(tabsActions.activateTab(reuse, hashHistory));
    }
    window.location.hash = `#/${mode}`;
    await waitFor(store, () => (currentMode() === mode ? true : undefined), 10000, `the ${mode} page`);
}

export function registerAppCommands(registry: CommandRegistry, store: StoreLike<unknown>): void {
    registry.register({
        id: 'app.status',
        label: 'Status',
        doc: 'Current mode (printing, laser, cnc, workspace), machine and toolhead, machine connection and selection.',
        cls: 'read',
        params: { type: 'object', properties: {} },
        handler: async () => statusOf(store.getState())
    });

    registry.register({
        id: 'app.projects.list',
        label: 'List open projects',
        doc: 'The projects open in Luban\'s tabs: mode, name, whether it is the one shown for its mode (live), active and unsaved.',
        cls: 'read',
        params: { type: 'object', properties: {} },
        handler: async () => {
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            const tabs = (store.getState() as any).project?.tabs;
            if (!tabs) {
                return { projects: [] };
            }
            const live = Object.values(tabs.activeDocByHead || {});
            return {
                projects: tabs.order.filter((id) => tabs.documents[id]).map((id) => {
                    const meta = tabs.documents[id];
                    return {
                        id,
                        mode: meta.headType,
                        name: documentDisplayName(meta, i18n._('key-Tabs/Untitled')),
                        live: live.includes(id),
                        active: tabs.activeTabId === id,
                        unsaved: !!meta.unSaved
                    };
                })
            };
        }
    });

    registry.register<{ mode: Mode }>({
        id: 'app.switch_mode',
        label: 'Switch mode',
        doc: 'Open the 3D printing, laser, CNC or workspace page. Each mode keeps its own project.',
        cls: 'edit',
        params: { type: 'object', required: ['mode'], properties: { mode: { type: 'string', enum: MODES } } },
        handler: async ({ mode }) => {
            await switchMode(store, mode);
            return { mode: currentMode() };
        }
    });

    registry.register({
        id: 'app.show_window',
        label: 'Show the Luban window',
        doc: 'Bring the Luban window to the front (also when Luban was started hidden).',
        cls: 'read',
        params: { type: 'object', properties: {} },
        handler: async () => {
            const { ipcRenderer } = window.require('electron');
            ipcRenderer.send('agent:show-window');
            return { shown: true };
        }
    });

    registry.register<{ maxWidth?: number }>({
        id: 'app.screenshot',
        label: 'Screenshot',
        doc: 'A PNG of the Luban window as it looks now (the plate, canvas or workspace). Returned as an image.',
        cls: 'read',
        params: { type: 'object', properties: { maxWidth: { type: 'integer', minimum: 200, maximum: 2000 } } },
        handler: async ({ maxWidth = 1000 }) => {
            const { ipcRenderer } = window.require('electron');
            const timeout = new Promise<never>((resolve, reject) => setTimeout(() => reject(new Error(
                'Luban could not draw its window in time (is the screen locked or the display asleep?).'
            )), 20000));
            const dataUrl: string = await Promise.race([ipcRenderer.invoke('agent:capture', { maxWidth }), timeout]);
            return { image: dataUrl };
        }
    });
}
