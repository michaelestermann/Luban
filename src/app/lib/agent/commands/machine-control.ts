import { WorkflowStatus } from '@snapmaker/luban-platform';

import { controller } from '../../../communication/socket-communication';
import SocketEvent from '../../../communication/socket-events';
import { HEAD_PRINTING } from '../../../constants';
import { SnapmakerArtisanMachine, SnapmakerRayMachine } from '../../../machines';
import i18n from '../../i18n';
import { describeJog, Jog, jogGcode } from '../machine-moves';
import type { CommandRegistry } from '../registry';
import type { StoreLike } from '../wait';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyState = any;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Store = StoreLike<AnyState> & { dispatch: (action: any) => any };

const JOG_SPEED = 1500;
const STILL_MS = 1500;
const MOVE_TIMEOUT_MS = 60000;
const BUSY = [WorkflowStatus.Running, WorkflowStatus.Pausing, WorkflowStatus.Paused];
const t = (text: string, options = {}) => i18n._(`key-Agent/Approval-${text}`, options);
const round3 = (v: unknown) => Math.round(Number(v || 0) * 1000) / 1000;

export function registerMachineControlCommands(registry: CommandRegistry, store: Store): void {
    const workspace = () => store.getState().workspace;

    const requireIdleMachine = () => {
        const w = workspace();
        if (!w.isConnected) {
            throw new Error('Not connected to a machine. Use machine.connect first.');
        }
        if (BUSY.includes(w.workflowStatus)) {
            throw new Error(`The machine is ${w.workflowStatus}: it cannot move now.`);
        }
    };

    const positionOf = () => {
        const { workPosition = {}, originOffset = {}, isMoving, isHomed, headType } = workspace();
        const work = { x: round3(workPosition.x), y: round3(workPosition.y), z: round3(workPosition.z) };
        const machine = headType === HEAD_PRINTING ? work : {
            x: round3(work.x - Number(originOffset.x || 0)),
            y: round3(work.y - Number(originOffset.y || 0)),
            z: round3(work.z - Number(originOffset.z || 0))
        };
        return {
            workMm: work,
            machineMm: machine,
            ...(workPosition.isFourAxis ? { bDegrees: round3(workPosition.b) } : {}),
            moving: !!isMoving,
            homed: isHomed
        };
    };

    // the position comes with the machine's status reports and a G-code move does not report "moving": a move is over
    // when the position stayed the same for STILL_MS (and isMoving, where reported, is false)
    const settle = async () => {
        const started = Date.now();
        let last = '';
        let since = Date.now();
        await new Promise((resolve) => setTimeout(resolve, 1000));
        while (Date.now() - started < MOVE_TIMEOUT_MS) {
            const now = JSON.stringify(workspace().workPosition);
            if (now !== last) {
                last = now;
                since = Date.now();
            } else if (Date.now() - since >= STILL_MS && !workspace().isMoving) {
                break;
            }
            await new Promise((resolve) => setTimeout(resolve, 250));
        }
        return positionOf();
    };

    const emit = async (event: string) => new Promise<void>((resolve, reject) => {
        controller.emitEvent(event).once(event, ({ err }) => (err ? reject(new Error(`The machine refused it (${err}).`)) : resolve()));
    });

    registry.register({
        id: 'machine.position',
        label: 'Toolhead position',
        doc: 'Where the toolhead is: work coordinates (relative to the work origin) and machine coordinates, in mm.',
        cls: 'read',
        params: { type: 'object', properties: {} },
        handler: async () => {
            if (!workspace().isConnected) {
                throw new Error('Not connected to a machine.');
            }
            return positionOf();
        }
    });

    registry.register<Jog & { speedMmPerMin?: number }>({
        id: 'machine.jog',
        label: 'Move the toolhead',
        doc: 'Move the toolhead by x, y, z mm (b degrees on the rotary module) from where it is, as Luban\'s jog buttons do. '
            + 'Positive z moves up. Use small steps near the material; machine.position tells where it is.',
        cls: 'execute',
        params: {
            type: 'object',
            properties: {
                x: { type: 'number', minimum: -500, maximum: 500 },
                y: { type: 'number', minimum: -500, maximum: 500 },
                z: { type: 'number', minimum: -300, maximum: 300 },
                b: { type: 'number', minimum: -360, maximum: 360 },
                speedMmPerMin: { type: 'number', minimum: 10, maximum: 6000 }
            }
        },
        precheck: (params) => {
            if (!jogGcode(params, JOG_SPEED)) {
                throw new Error('Give at least one of x, y, z, b (not 0).');
            }
        },
        approvalSummary: (params) => t('Move the toolhead by {{- moves}}.', { moves: describeJog(params) }),
        handler: async ({ speedMmPerMin = JOG_SPEED, ...jog }) => {
            requireIdleMachine();
            await workspace().server.executeGcode(jogGcode(jog, speedMmPerMin));
            return settle();
        }
    });

    registry.register({
        id: 'machine.work_origin.go',
        label: 'Go to the work origin',
        doc: 'Move the toolhead to the work origin (the zero point of the job), as Luban\'s "Go To Work Origin" button does.',
        cls: 'execute',
        params: { type: 'object', properties: {} },
        approvalSummary: () => t('Move the toolhead to the work origin.'),
        handler: async () => {
            requireIdleMachine();
            const { server, workPosition, headType, activeMachine } = workspace();
            // as the button: lift first when above the origin, else move over it first
            const axes = Number(workPosition?.z) > 0 ? ['X', 'Y', 'B', 'Z'] : ['Z', 'X', 'Y', 'B'];
            const gcode = `G0 ${axes.map((axis) => `${axis}0`).join(' ')} F${JOG_SPEED}`;
            if (activeMachine?.identifier === SnapmakerRayMachine.identifier) {
                await server.executeGcode(gcode);
            } else {
                server.coordinateMove(axes.map((axis) => ({ axis, distance: 0 })), gcode, JOG_SPEED, headType);
            }
            return settle();
        }
    });

    registry.register({
        id: 'machine.work_origin.set',
        label: 'Set the work origin here',
        doc: 'Make the current toolhead position the work origin (zero point) of the job, as Luban\'s "Set Work Origin" button does. '
            + 'Move the toolhead there first (machine.jog); for the laser, at the corner or center the job is set up for.',
        cls: 'execute',
        params: { type: 'object', properties: {} },
        approvalSummary: () => t('Set the current toolhead position as the work origin.'),
        handler: async () => {
            requireIdleMachine();
            const { server, activeMachine } = workspace();
            // Artisan: M500 stores it (power loss recovery)
            const gcode = activeMachine?.identifier === SnapmakerArtisanMachine.identifier ? 'G92 X0 Y0 Z0 B0\nM500' : 'G92 X0 Y0 Z0 B0';
            await server.executeGcode(gcode);
            return settle();
        }
    });

    registry.register<{ on: boolean }>({
        id: 'machine.laser.crosshair',
        label: 'Laser crosshair',
        doc: 'Turn the crosshair (the red target that shows where the laser will hit) on or off, to place the work origin.',
        cls: 'execute',
        params: { type: 'object', required: ['on'], properties: { on: { type: 'boolean' } } },
        precheck: (params, state) => {
            if (state.workspace?.isConnected && !state.workspace.activeTool?.metadata?.supportCrosshair) {
                throw new Error('This laser module has no crosshair.');
            }
        },
        approvalSummary: ({ on }) => (on ? t('Turn the laser crosshair on.') : t('Turn the laser crosshair off.')),
        handler: async ({ on }) => {
            requireIdleMachine();
            await emit(on ? SocketEvent.TurnOnCrosshair : SocketEvent.TurnOffCrosshair);
            return { crosshair: on };
        }
    });

    registry.register<{ on: boolean }>({
        id: 'machine.laser.test_beam',
        label: 'Laser test beam',
        doc: 'Turn the laser on at low power (to see the spot, e.g. for focusing) or off again. The beam is visible laser light: '
            + 'the enclosure must be closed or the user must wear the safety goggles. Turn it off when done.',
        cls: 'execute',
        params: { type: 'object', required: ['on'], properties: { on: { type: 'boolean' } } },
        approvalSummary: ({ on }) => (on
            ? t('Turn the laser on at low power (test beam). Close the enclosure or wear the safety goggles.')
            : t('Turn the laser test beam off.')),
        handler: async ({ on }) => {
            requireIdleMachine();
            if (workspace().headType !== 'laser') {
                throw new Error('The connected toolhead is not a laser.');
            }
            await emit(on ? SocketEvent.TurnOnTestLaser : SocketEvent.TurnOffLaser);
            return { testBeam: on };
        }
    });

    registry.register<{ gcode: string }>({
        id: 'machine.gcode.send',
        label: 'Send G-code',
        doc: 'Send G-code lines to the machine, as Luban\'s console does (e.g. M114, G28). For what no other command covers; the user '
            + 'sees the lines before they run. Calibration and bed leveling of Snapmaker machines run on the machine\'s touchscreen.',
        cls: 'execute',
        params: { type: 'object', required: ['gcode'], properties: { gcode: { type: 'string' } } },
        approvalSummary: ({ gcode }, state) => t('Send G-code to {{- machine}}: {{- gcode}}', {
            machine: state.workspace?.server?.name || 'Snapmaker',
            gcode: gcode.trim().split(/\r?\n/).join(' · ')
        }),
        handler: async ({ gcode }) => {
            requireIdleMachine();
            await workspace().server.executeGcode(gcode.trim());
            return { sent: gcode.trim().split(/\r?\n/).length };
        }
    });
}
