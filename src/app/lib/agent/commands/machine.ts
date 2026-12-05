import { WorkflowStatus } from '@snapmaker/luban-platform';

import { controller } from '../../../communication/socket-communication';
import { CONNECTION_STATUS_CONNECTED, CONNECTION_STATUS_IDLE, CONNECTION_STATUS_REQUIRE_AUTH } from '../../../constants';
import { findMachineByName, LEVEL_TWO_POWER_LASER_FOR_SM2, MACHINE_TOOL_HEADS } from '../../../constants/machines';
import { actions as workspaceActions } from '../../../flux/workspace';
import connectActions from '../../../flux/workspace/actions-connect';
import discoverActions from '../../../flux/workspace/actions-discover';
import { MachineAgent } from '../../../flux/workspace/MachineAgent';
import { ConnectionType } from '../../../flux/workspace/state';
import { L2WLaserToolModule } from '../../../machines/snapmaker-2-toolheads';
import { sendJobToWorkspace } from '../../../ui/widgets/CncLaserOutput/load-gcode-to-workspace';
import i18n from '../../i18n';
import { machineLabel, machineMismatch, plannedJob, SM2_MACHINES, startSummary } from '../job-summary';
import { agentProviders } from '../providers';
import type { CommandRegistry } from '../registry';
import type { StoreLike } from '../wait';
import { pollFor, waitFor } from '../wait';
import { currentMode, switchMode } from './app';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyState = any;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Store = StoreLike<AnyState> & { dispatch: (action: any) => any };

const CONNECT_TIMEOUT_MS = 120000;
const STOP_ATTEMPTS = 3;
const STOP_SETTLE_MS = 3000;

const round = (n: unknown) => (Number.isFinite(Number(n)) ? Math.round(Number(n) * 10) / 10 : null);

export function machineStatusOf(state: AnyState) {
    const w = state.workspace || {};
    const info = w.gcodePrintingInfo || {};
    const printing = w.headType === 'printing';
    return {
        connected: !!w.isConnected,
        connectionStatus: w.connectionStatus,
        machine: w.isConnected ? { name: w.server?.name || null, address: w.server?.address || null, model: w.machineIdentifier || null } : null,
        headType: w.headType || null,
        toolHead: w.toolHead || null,
        workflowStatus: w.workflowStatus,
        homed: w.isConnected ? (w.isHomed ?? null) : null,
        job: w.gcodeFile ? { file: w.gcodeFile.name || w.gcodeFile.uploadName, type: w.gcodeFile.type || null } : null,
        progress: info.total ? {
            percent: round((info.sent / info.total) * 100),
            elapsedSeconds: round((info.elapsedTime || 0) / 1000),
            remainingSeconds: round((info.remainingTime || 0) / 1000)
        } : null,
        temperatures: printing ? {
            nozzle: { current: round(w.nozzleTemperature), target: round(w.nozzleTargetTemperature) },
            nozzleRight: { current: round(w.nozzleRightTemperature), target: round(w.nozzleRightTargetTemperature) },
            bed: { current: round(w.heatedBedTemperature), target: round(w.heatedBedTargetTemperature) }
        } : null,
        enclosureDoorOpen: !!w.isEnclosureDoorOpen,
        emergencyStopped: !!w.isEmergencyStopped
    };
}

const agentsOf = (state: AnyState) => (state.workspace.machineAgents || []).map((agent: MachineAgent) => ({
    name: agent.name,
    address: agent.address || null,
    port: agent.port || null
}));

const LASER_FOCUS = ['current_height', 'material_thickness'];

// Snapmaker 2.0 lasers take their height at the start (Luban's laser start dialog); the newer machines use the work
// origin and focus set on the machine
const takesLaserHeightAtStart = (w: AnyState) => w.headType === 'laser' && SM2_MACHINES.includes(w.activeMachine?.identifier);

const HOME_TIMEOUT_MS = 3 * 60 * 1000;

// a machine must be homed after it was switched on (Luban shows its "Go Home" dialog until then); some never need it
const describe = ({ machine, toolHead }: { machine?: string; toolHead?: string }) => [
    findMachineByName(machine)?.fullName || machine || 'unknown machine',
    MACHINE_TOOL_HEADS[toolHead]?.label ? i18n._(MACHINE_TOOL_HEADS[toolHead].label) : toolHead
].filter(Boolean).join(' with ');

const refuseMismatch = (state: AnyState) => {
    const mismatch = machineMismatch(state);
    if (mismatch) {
        throw new Error(`Luban is set up for ${describe(mismatch.configured)}, but the connected machine is ${describe(mismatch.connected)}; `
            + 'the G-code was made for the other one. Ask the user to change the machine or toolhead in Luban\'s machine settings '
            + '(or put on the right head), then generate the G-code again.');
    }
};

const needsHoming = (w: AnyState) => w.isConnected && w.isHomed === false && w.activeMachineToolOptions?.goHomeOnConnection !== false;

// SACP machines report stopped or completed, the others go back to idle
const STOPPED = [WorkflowStatus.Idle, WorkflowStatus.Stopped, WorkflowStatus.Completed];

export function registerMachineCommands(registry: CommandRegistry, store: Store): void {
    const workspace = () => store.getState().workspace;

    // as the OK of Luban's "Go Home" dialog, which closes once the machine reports it is homed
    const home = async () => {
        store.dispatch(workspaceActions.executeGcodeAutoHome());
        await waitFor(store, (s) => (s.workspace.isHomed ? true : undefined), HOME_TIMEOUT_MS, 'the machine to home');
    };

    const requireConnected = () => {
        if (!workspace().isConnected) {
            throw new Error('Luban is not connected to a machine. Use machine.connect (machine.discover lists the machines).');
        }
    };

    registry.register({
        id: 'machine.status',
        label: 'Machine status',
        doc: 'The connected machine: job state (idle, running, paused), progress, temperatures, toolhead, enclosure door and emergency stop.',
        cls: 'read',
        params: { type: 'object', properties: {} },
        handler: async () => machineStatusOf(store.getState())
    });

    registry.register<{ seconds?: number }>({
        id: 'machine.discover',
        label: 'Find machines',
        doc: 'Search the local network for Snapmaker machines (a few seconds) and list them with their address.',
        cls: 'read',
        params: { type: 'object', properties: { seconds: { type: 'integer', minimum: 1, maximum: 15 } } },
        handler: async ({ seconds = 4 }) => {
            store.dispatch(connectActions.setConnectionType(ConnectionType.WiFi));
            controller.subscribeDiscover(ConnectionType.WiFi, true);
            store.dispatch(discoverActions.discoverNetworkedMachines());
            await new Promise((resolve) => setTimeout(resolve, seconds * 1000));
            if (currentMode() !== 'workspace') {
                // the Connection panel of the workspace keeps its own subscription while it is open
                controller.subscribeDiscover(ConnectionType.WiFi, false);
            }
            return { machines: agentsOf(store.getState()) };
        }
    });

    registry.register<{ address?: string; name?: string }>({
        id: 'machine.connect',
        label: 'Connect to a machine',
        doc: 'Connect over Wi-Fi by address (IP) or by name from machine.discover. The first connection to a machine must be confirmed '
            + 'on its touchscreen: the reply then says so while Luban waits (up to 2 minutes).',
        cls: 'execute',
        params: { type: 'object', properties: { address: { type: 'string' }, name: { type: 'string' } } },
        approvalSummary: ({ address, name }) => i18n._('key-Agent/Approval-Connect Luban to the machine {{- machine}}.', { machine: name || address }),
        handler: async ({ address, name }) => {
            if (workspace().isConnected) {
                const server = workspace().server;
                if ((!address || server?.address === address) && (!name || server?.name === name)) {
                    return machineStatusOf(store.getState());
                }
                throw new Error(`Luban is already connected to ${server?.name || server?.address}. Disconnect first (machine.disconnect).`);
            }
            let agent: MachineAgent = workspace().machineAgents.find((a: MachineAgent) => (address && a.address === address) || (name && a.name === name));
            if (!agent && address) {
                agent = store.dispatch(discoverActions.addAgentByAddress(address));
            }
            if (!agent) {
                throw new Error('No such machine. Run machine.discover, or give its IP address.');
            }
            store.dispatch(connectActions.setConnectionType(ConnectionType.WiFi));
            const connecting = store.dispatch(connectActions.connect(agent));
            let neededAuth = false;
            const outcome = await Promise.race([
                connecting
                    .then(({ msg, code }) => (msg ? { failed: `${msg}${code ? ` (code ${code})` : ''}` } : undefined))
                    // "Connection cancelled": the status left "connecting" before connect() returned, also when the machine
                    // answered first. The Connect button ignores it too; the status below decides
                    .catch(() => undefined),
                waitFor(store, (s) => {
                    const status = s.workspace.connectionStatus;
                    if (status === CONNECTION_STATUS_REQUIRE_AUTH) {
                        neededAuth = true;
                    }
                    if (status === CONNECTION_STATUS_CONNECTED && s.workspace.isConnected) {
                        return { connected: true };
                    }
                    return status === CONNECTION_STATUS_IDLE && neededAuth ? { failed: 'The connection was not confirmed on the machine.' } : undefined;
                }, CONNECT_TIMEOUT_MS, 'the machine to accept the connection (confirm it on the touchscreen)')
            ]);
            const settled = outcome || await waitFor(store, (s) => {
                if (s.workspace.isConnected) {
                    return { connected: true };
                }
                return s.workspace.connectionStatus === CONNECTION_STATUS_IDLE ? { failed: 'Luban dropped the connection.' } : undefined;
            }, CONNECT_TIMEOUT_MS, 'the machine to accept the connection (confirm it on the touchscreen)');
            if ('failed' in settled) {
                throw new Error(`Could not connect: ${settled.failed}`);
            }
            // the job state arrives with the machine's first status report
            await waitFor(store, (s) => (s.workspace.workflowStatus && s.workspace.workflowStatus !== WorkflowStatus.Unknown ? true : undefined),
                5000, 'the machine status').catch(() => undefined);
            return { ...machineStatusOf(store.getState()), confirmedOnTouchscreen: neededAuth };
        }
    });

    registry.register({
        id: 'machine.disconnect',
        label: 'Disconnect from the machine',
        doc: 'Disconnect Luban from the machine. A running job keeps running on the machine.',
        cls: 'execute',
        params: { type: 'object', properties: {} },
        approvalSummary: () => i18n._('key-Agent/Approval-Disconnect Luban from the machine (a running job keeps running).'),
        handler: async () => {
            const server = workspace().server;
            if (server && workspace().isConnected) {
                await store.dispatch(connectActions.disconnect(server));
            }
            return machineStatusOf(store.getState());
        }
    });

    registry.register({
        id: 'machine.home',
        label: 'Home the machine',
        doc: 'Move the axes to their start position. Needed once after the machine was switched on (machine.status: homed false); '
            + 'machine.job.start does it by itself when needed.',
        cls: 'execute',
        params: { type: 'object', properties: {} },
        approvalSummary: (params, state) => i18n._('key-Agent/Approval-Home {{- machine}} (the axes move to their start position).', {
            machine: machineLabel(state.workspace.server?.name, state)
        }),
        handler: async () => {
            requireConnected();
            if (!workspace().isHomed) {
                await home();
            }
            return machineStatusOf(store.getState());
        }
    });

    registry.register<{ from?: string }>({
        id: 'machine.job.load',
        label: 'Load a job into the workspace',
        doc: 'Send the G-code made in 3D printing (the last slice), laser or CNC to the workspace, where it can be started on the machine. '
            + '`from` defaults to the mode Luban shows now.',
        cls: 'edit',
        params: { type: 'object', properties: { from: { type: 'string', enum: ['printing', 'laser', 'cnc'] } } },
        handler: async ({ from }) => {
            const mode = currentMode();
            const head = from || (['printing', 'laser', 'cnc'].includes(mode) ? mode : 'printing');
            const source = store.getState()[head];
            const gcodeFile = source.gcodeFile;
            if (!gcodeFile) {
                throw new Error(head === 'printing' ? 'Nothing is sliced. Slice first (print_model).' : `There is no ${head} G-code. Generate it first.`);
            }
            if (head === 'printing') {
                // the output panel adds the thumbnail and opens the workspace tab, as its button does
                await switchMode(store, 'printing');
                const load = await waitFor(store, () => agentProviders.get('printing.loadToWorkspace'), 10000, 'the printing page');
                await load();
            } else {
                const files = source.gcodeFiles?.length ? source.gcodeFiles : [gcodeFile];
                // drawn in the workspace at once (no preview dialog left open over the page)
                await store.dispatch(sendJobToWorkspace(head, files, true));
                await switchMode(store, 'workspace');
            }
            const loaded = await waitFor(store, (s) => (s.workspace.gcodeFile?.uploadName === gcodeFile.uploadName ? s.workspace.gcodeFile : undefined),
                30000, 'the G-code to load in the workspace');
            return { from: head, file: loaded.name || loaded.uploadName, mode: currentMode() };
        }
    });

    registry.register({
        id: 'machine.job.start',
        label: 'Start the job',
        doc: 'Start the G-code loaded in the workspace on the connected machine (the same as Start in the workspace). '
            + 'Under "Ask first" the user approves it with a summary of machine, file and time.',
        cls: 'execute',
        params: {
            type: 'object',
            properties: {
                laserFocus: { type: 'string', enum: LASER_FOCUS },
                materialThicknessMm: { type: 'number', minimum: 0 }
            }
        },
        precheck: (params, state, before) => {
            const { isConnected, workflowStatus } = state.workspace || {};
            if (isConnected && workflowStatus && ![WorkflowStatus.Idle, WorkflowStatus.Unknown].includes(workflowStatus)) {
                throw new Error(STOPPED.includes(workflowStatus)
                    ? `The machine still reports the last job as ${workflowStatus}. Confirm it on the machine's screen, then try again.`
                    : `The machine is ${workflowStatus}, not idle. Check machine.status.`);
            }
            refuseMismatch(state);
            const job = plannedJob(state, before, currentMode());
            if (!job.fileName) {
                throw new Error(job.head && job.head !== 'printing'
                    ? `There is no ${job.head} G-code to start. Generate it first.`
                    : 'There is no job to start. Slice or generate the G-code first.');
            }
        },
        approvalSummary: (params, state, before) => startSummary(state, params, before, currentMode()),
        handler: async ({ laserFocus, materialThicknessMm }) => {
            requireConnected();
            const { gcodeFile, workflowStatus } = workspace();
            if (!gcodeFile) {
                throw new Error('No G-code is loaded in the workspace. Use machine.job.load first.');
            }
            if (STOPPED.includes(workflowStatus) && workflowStatus !== WorkflowStatus.Idle) {
                throw new Error(`The machine still reports the last job as ${workflowStatus}. Confirm it on the machine's screen, then try again.`);
            }
            if (workflowStatus !== WorkflowStatus.Idle) {
                throw new Error(`The machine is ${workflowStatus}, not idle. Check machine.status.`);
            }
            refuseMismatch(store.getState());
            if (takesLaserHeightAtStart(workspace())) {
                if (!laserFocus) {
                    throw new Error('needs_decision: this laser takes its height at the start. Ask the user: focus at the current height '
                        + '(laserFocus "current_height", they focused it by hand), or from the material thickness (laserFocus "material_thickness" '
                        + 'with materialThicknessMm).');
                }
                if (laserFocus === 'material_thickness' && !(materialThicknessMm >= 0)) {
                    throw new Error('Give materialThicknessMm with laserFocus "material_thickness".');
                }
                // as Luban's laser start dialog (semi-automatic / manual mode) sets them
                const byThickness = laserFocus === 'material_thickness';
                const toolHead = workspace().toolHead;
                store.dispatch(workspaceActions.updateIsLaserPrintAutoMode(
                    byThickness && ![LEVEL_TWO_POWER_LASER_FOR_SM2, L2WLaserToolModule.identifier].includes(toolHead)
                ));
                store.dispatch(workspaceActions.updateMaterialThickness(byThickness ? materialThicknessMm : -1));
                store.dispatch(workspaceActions.updateMaterialThicknessSource('user'));
            }
            if (needsHoming(workspace())) {
                await home();
            }
            await switchMode(store, 'workspace');
            const run = await waitFor(store, () => agentProviders.get('workspace.run'), 15000, 'the workspace page');
            let refused: { msg: string; code: number } | null = null;
            run((res) => {
                refused = res;
            });
            const started = await pollFor(() => {
                if (refused) {
                    return false;
                }
                return [WorkflowStatus.Running, WorkflowStatus.Starting].includes(workspace().workflowStatus) ? true : undefined;
            }, 120000, 'the machine to start the job', 500);
            if (!started) {
                const reasons = { 202: 'Filament ran out', 203: 'The enclosure door is open' };
                throw new Error(`The machine did not start the job: ${reasons[refused.code] || refused.msg} (code ${refused.code}).`);
            }
            return machineStatusOf(store.getState());
        }
    });

    registry.register({
        id: 'machine.job.pause',
        label: 'Pause the job',
        doc: 'Pause the running job. Always allowed (no approval needed).',
        cls: 'halt',
        params: { type: 'object', properties: {} },
        handler: async () => {
            requireConnected();
            if (workspace().workflowStatus !== WorkflowStatus.Running) {
                throw new Error(`Nothing to pause: the machine is ${workspace().workflowStatus}.`);
            }
            await switchMode(store, 'workspace');
            const pause = await waitFor(store, () => agentProviders.get('workspace.pause'), 15000, 'the workspace page');
            pause();
            await waitFor(store, (s) => ([WorkflowStatus.Paused, WorkflowStatus.Pausing].includes(s.workspace.workflowStatus) ? true : undefined),
                60000, 'the job to pause');
            return machineStatusOf(store.getState());
        }
    });

    registry.register({
        id: 'machine.job.stop',
        label: 'Stop the job',
        doc: 'Stop the running or paused job. Always allowed (no approval needed).',
        cls: 'halt',
        params: { type: 'object', properties: {} },
        handler: async () => {
            requireConnected();
            if (STOPPED.includes(workspace().workflowStatus)) {
                return machineStatusOf(store.getState());
            }
            await switchMode(store, 'workspace');
            const stop = await waitFor(store, () => agentProviders.get('workspace.stop'), 15000, 'the workspace page');
            // a machine can accept a stop right after the start and go on running: check that it stays stopped
            for (let attempt = 0; attempt < STOP_ATTEMPTS; attempt++) {
                stop();
                await waitFor(store, (s) => (STOPPED.includes(s.workspace.workflowStatus) ? true : undefined), 120000, 'the job to stop');
                await new Promise((resolve) => setTimeout(resolve, STOP_SETTLE_MS));
                if (STOPPED.includes(workspace().workflowStatus)) {
                    return machineStatusOf(store.getState());
                }
            }
            throw new Error(`The machine is still ${workspace().workflowStatus} after ${STOP_ATTEMPTS} stops. `
                + 'Tell the user to stop it on the machine (touchscreen or power switch).');
        }
    });

    registry.register({
        id: 'machine.job.resume',
        label: 'Resume the job',
        doc: 'Resume a paused job.',
        cls: 'execute',
        params: { type: 'object', properties: {} },
        approvalSummary: (params, state) => i18n._('key-Agent/Approval-Resume the paused job on {{- machine}}.', { machine: machineLabel(state.workspace.server?.name, state) }),
        handler: async () => {
            requireConnected();
            if (workspace().workflowStatus !== WorkflowStatus.Paused) {
                throw new Error(`Nothing to resume: the machine is ${workspace().workflowStatus}.`);
            }
            await switchMode(store, 'workspace');
            const run = await waitFor(store, () => agentProviders.get('workspace.run'), 15000, 'the workspace page');
            let refused: { msg: string; code: number } | null = null;
            run((res) => {
                refused = res;
            });
            const resumed = await pollFor(() => {
                if (refused) {
                    return false;
                }
                return workspace().workflowStatus === WorkflowStatus.Running ? true : undefined;
            }, 60000, 'the job to resume', 500);
            if (!resumed) {
                throw new Error(`The machine did not resume: ${refused.msg} (code ${refused.code}).`);
            }
            return machineStatusOf(store.getState());
        }
    });
}
