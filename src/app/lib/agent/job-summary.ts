import { SnapmakerA150Machine, SnapmakerA250Machine, SnapmakerA350Machine } from '../../machines';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyState = any;

export const SM2_MACHINES = [SnapmakerA150Machine.identifier, SnapmakerA250Machine.identifier, SnapmakerA350Machine.identifier];

interface PlannedStep { id: string; params?: Record<string, unknown> }

const HEADS = ['printing', 'laser', 'cnc'];

/**
 * The job a start would run: the one in the workspace, or, when the same batch connects and loads first, the one
 * it will connect to and load (so the approval can name them before they happen).
 */
export function plannedJob(state: AnyState, before: PlannedStep[] = [], mode = '') {
    const w = state.workspace || {};
    const load = before.find((step) => step.id === 'machine.job.load');
    const connect = before.find((step) => step.id === 'machine.connect');
    const head = load ? String(load.params?.from || (HEADS.includes(mode) ? mode : 'printing')) : w.headType;
    const file = load ? state[head]?.gcodeFile : w.gcodeFile;
    const seconds = Number(file?.estimated_time ?? file?.estimatedTime ?? (head === 'printing' && load ? state.printing?.printTime : 0)) || 0;
    const machineName = w.isConnected ? w.server?.name : (connect?.params?.name || connect?.params?.address);
    const machineId = w.isConnected ? w.activeMachine?.identifier : state.machine?.activeMachine?.identifier;
    return {
        head,
        fileName: file ? (file.renderGcodeFileName || file.name || file.uploadName) : null,
        minutes: seconds ? Math.max(1, Math.round(seconds / 60)) : null,
        machineName: machineName || w.server?.name || null,
        toolHead: (w.isConnected && w.toolHead) || state.machine?.toolHead?.[`${head}Toolhead`] || null,
        laserHeightAtStart: head === 'laser' && SM2_MACHINES.includes(machineId)
    };
}

export function startSummary(state: AnyState, params: { laserFocus?: string; materialThicknessMm?: number }, before: PlannedStep[] = [], mode = '') {
    const job = plannedJob(state, before, mode);
    let laser = '';
    if (job.laserHeightAtStart) {
        laser = params.laserFocus === 'material_thickness' ? ` Laser focus: material ${params.materialThicknessMm} mm thick.` : ' Laser focus: the current height.';
    } else if (job.head === 'laser') {
        laser = ' The laser uses the work origin and focus set on the machine.';
    } else if (job.head === 'cnc') {
        laser = ' The CNC starts at the work origin set on the machine (check the bit and that the material is clamped).';
    }
    const w = state.workspace || {};
    let homing = '';
    if (!w.isConnected) {
        homing = ' It homes first if it was just switched on.';
    } else if (w.isHomed === false) {
        homing = ' It homes first (the axes move to their start position).';
    }
    return `Start "${job.fileName || 'no file'}" on ${job.machineName || 'the machine'}${job.toolHead ? ` (${job.toolHead})` : ''}.`
        + `${job.minutes ? ` About ${job.minutes} min.` : ''}${homing}${laser}`;
}

/**
 * Luban's "Inconsistent Machine Model" check: the connected machine or head differs from the one Luban is set up
 * for (the G-code was made for that one). Identifiers, or null when they match or nothing is known.
 */
export function machineMismatch(state: AnyState) {
    const w = state.workspace || {};
    if (!w.isConnected || w.connectionType === 'serial') {
        return null;
    }
    const configured = { machine: state.machine?.series, toolHead: state.machine?.toolHead?.[`${w.headType}Toolhead`] };
    const connected = { machine: w.machineIdentifier, toolHead: w.toolHead };
    const machineDiffers = !!connected.machine && configured.machine !== connected.machine;
    const toolHeadDiffers = !!connected.toolHead && configured.toolHead !== connected.toolHead;
    return machineDiffers || toolHeadDiffers ? { configured, connected } : null;
}
