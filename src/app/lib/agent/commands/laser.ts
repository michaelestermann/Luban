import { HEAD_LASER } from '../../../constants';
import { actions as editorActions } from '../../../flux/editor';
import { applyToolDefinition } from '../../../toolpaths/apply-tool-definition';
import { goToStep } from '../../../ui/pages/CncLaserShared/editor-step-actions';
import { STEP_STAGE } from '../../manager/ProgressManager';
import i18n from '../../i18n';
import type { CommandRegistry } from '../registry';
import type { StoreLike } from '../wait';
import { waitFor } from '../wait';
import { switchMode } from './app';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyState = any;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Store = StoreLike<AnyState> & { dispatch: (action: any) => any };

const MODES = ['vector', 'greyscale', 'bw', 'halftone'];
const round2 = (n: unknown) => Math.round(Number(n || 0) * 100) / 100;

const setting = (preset, key) => preset.settings?.[key]?.default_value;

export const presetSummary = (preset) => ({
    id: preset.definitionId,
    name: i18n._(preset.i18nName || preset.name),
    category: i18n._(preset.i18nCategory || preset.category),
    pathType: setting(preset, 'path_type'),
    workSpeed: setting(preset, 'work_speed'),
    power: setting(preset, 'fixed_power'),
    passes: setting(preset, 'multi_passes')
});

const modelsOf = (state: AnyState) => (state.laser.modelGroup?.getModels() || []).map((model) => ({
    id: model.modelID,
    name: model.modelName,
    mode: model.mode,
    visible: model.visible !== false,
    positionMm: { x: round2(model.transformation?.positionX), y: round2(model.transformation?.positionY) },
    sizeMm: { width: round2(model.transformation?.width), height: round2(model.transformation?.height) }
}));

const toolPathsOf = (state: AnyState) => (state.laser.toolPathGroup?.toolPaths || []).map((toolPath) => ({
    id: toolPath.id,
    name: toolPath.name,
    type: toolPath.type,
    preset: toolPath.toolParams?.definitionId || null,
    models: [...(toolPath.modelMap?.keys() || [])].length,
    visible: toolPath.visible
}));

const base64ToFile = (name: string, dataBase64: string): File => {
    const binary = atob(dataBase64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
        bytes[i] = binary.charCodeAt(i);
    }
    const type = /\.svg$/i.test(name) ? 'image/svg+xml' : '';
    return new File([bytes], name, { type });
};

export function registerLaserCommands(registry: CommandRegistry, store: Store): void {
    const laser = () => store.getState().laser;

    // the laser page loads the material presets and builds the canvas when it opens
    const ensureLaser = async () => {
        await switchMode(store, 'laser');
        await waitFor(store, (s) => (s.laser.toolDefinitions?.length && s.laser.SVGActions?.svgContentGroup ? true : undefined),
            30000, 'the laser page');
    };

    registry.register({
        id: 'laser.presets.list',
        label: 'List laser material presets',
        doc: 'The laser presets for the active laser module: material (category), name (operation and thickness), path type '
            + '(path = cut or line engrave, fill = area engrave), speed, power and passes. Ask the user which material and thickness they use.',
        cls: 'read',
        params: { type: 'object', properties: {} },
        handler: async () => {
            await ensureLaser();
            return { toolHead: store.getState().machine.toolHead?.laserToolhead || null, presets: laser().toolDefinitions.map(presetSummary) };
        }
    });

    registry.register({
        id: 'laser.models.list',
        label: 'List objects on the laser canvas',
        doc: 'The objects on the laser canvas with position and size in mm.',
        cls: 'read',
        params: { type: 'object', properties: {} },
        handler: async () => ({ models: modelsOf(store.getState()) })
    });

    registry.register<{ name: string; dataBase64: string; mode?: string }>({
        id: 'laser.image.import',
        label: 'Import an image or SVG for the laser',
        doc: 'Add an SVG (vector) or a bitmap (PNG, JPG: greyscale, bw or halftone) to the laser canvas. luban-mcp fills dataBase64 from `path`.',
        cls: 'edit',
        params: {
            type: 'object',
            required: ['name', 'dataBase64'],
            properties: { name: { type: 'string' }, dataBase64: { type: 'string' }, mode: { type: 'string', enum: MODES } }
        },
        handler: async ({ name, dataBase64, mode }) => {
            await ensureLaser();
            const before = laser().modelGroup.getModels().length;
            const processMode = mode || (/\.(svg|dxf)$/i.test(name) ? 'vector' : 'greyscale');
            let failure: string | null = null;
            store.dispatch(editorActions.uploadImage(HEAD_LASER, base64ToFile(name, dataBase64), processMode, (err) => {
                failure = err?.message || String(err);
            }, true, undefined));
            await waitFor(store, (s) => {
                if (failure || s.laser.stage === STEP_STAGE.CNC_LASER_UPLOAD_IMAGE_FAILED) {
                    return true;
                }
                return s.laser.modelGroup.getModels().length > before ? true : undefined;
            }, 120000, `${name} to load`);
            if (failure || laser().modelGroup.getModels().length <= before) {
                throw new Error(`Luban could not load ${name}${failure ? `: ${failure}` : ''}.`);
            }
            return { models: modelsOf(store.getState()) };
        }
    });

    registry.register({
        id: 'laser.models.clear',
        label: 'Remove all laser objects',
        doc: 'Remove every object from the laser canvas (can be undone in Luban).',
        cls: 'edit',
        params: { type: 'object', properties: {} },
        handler: async () => {
            await ensureLaser();
            if (laser().modelGroup.getModels().length) {
                await store.dispatch(editorActions.selectAllElements(HEAD_LASER));
                store.dispatch(editorActions.removeSelectedModel(HEAD_LASER));
            }
            return { models: modelsOf(store.getState()) };
        }
    });

    registry.register<{ preset: string }>({
        id: 'laser.toolpath.create',
        label: 'Create a laser toolpath',
        doc: 'Create one toolpath for all objects on the canvas with a preset from laser.presets.list (the material, operation and thickness).',
        cls: 'edit',
        params: { type: 'object', required: ['preset'], properties: { preset: { type: 'string' } } },
        handler: async ({ preset }) => {
            await ensureLaser();
            const definition = laser().toolDefinitions.find((d) => d.definitionId === preset);
            if (!definition) {
                throw new Error(`No laser preset "${preset}". Use laser.presets.list.`);
            }
            if (!laser().modelGroup.getModels().length) {
                throw new Error('There is nothing on the laser canvas. Import an SVG or image first.');
            }
            await store.dispatch(editorActions.selectAllElements(HEAD_LASER));
            const toolPath = store.dispatch(editorActions.createToolPath(HEAD_LASER));
            if (!toolPath) {
                throw new Error('Luban could not create one toolpath for these objects (they must be of one type: all vector or all bitmap).');
            }
            await store.dispatch(editorActions.saveToolPath(HEAD_LASER, applyToolDefinition(HEAD_LASER, toolPath, definition)));
            await store.dispatch(editorActions.changeActiveToolListDefinition(HEAD_LASER, definition.definitionId, definition.name));
            return { toolPaths: toolPathsOf(store.getState()), preset: presetSummary(definition) };
        }
    });

    registry.register({
        id: 'laser.toolpaths.list',
        label: 'List laser toolpaths',
        doc: 'The toolpaths (operations) of the laser project with their preset.',
        cls: 'read',
        params: { type: 'object', properties: {} },
        handler: async () => ({ toolPaths: toolPathsOf(store.getState()) })
    });

    registry.register({
        id: 'laser.toolpaths.clear',
        label: 'Remove all laser toolpaths',
        doc: 'Remove every toolpath (the objects stay).',
        cls: 'edit',
        params: { type: 'object', properties: {} },
        handler: async () => {
            const ids = laser().toolPathGroup.toolPaths.map((toolPath) => toolPath.id);
            if (ids.length) {
                store.dispatch(editorActions.deleteToolPath(HEAD_LASER, ids));
            }
            return { toolPaths: toolPathsOf(store.getState()) };
        }
    });

    registry.register({
        id: 'laser.gcode.generate',
        label: 'Generate laser G-code',
        doc: 'Preview the toolpaths and generate the G-code (the stepper\'s "3 G-code" step). Returns the file and the estimated time.',
        cls: 'edit',
        params: { type: 'object', properties: {} },
        handler: async () => {
            await ensureLaser();
            if (!laser().toolPathGroup.toolPaths.length) {
                throw new Error('There is no toolpath. Create one first (laser.toolpath.create).');
            }
            const previous = laser().gcodeFile;
            await store.dispatch(goToStep(HEAD_LASER, 'gcode'));
            const outcome = await waitFor(store, (s) => {
                if (s.laser.stage === STEP_STAGE.CNC_LASER_GENERATE_GCODE_FAILED || s.laser.previewFailed) {
                    return 'failed';
                }
                return s.laser.gcodeFile && s.laser.gcodeFile !== previous && !s.laser.isGcodeGenerating ? 'done' : undefined;
            }, 10 * 60 * 1000, 'the laser G-code');
            if (outcome === 'failed') {
                throw new Error('Luban could not generate the laser G-code. Check the toolpath settings.');
            }
            const { gcodeFile, modelGroup } = laser();
            return {
                gcodeFile: gcodeFile.uploadName,
                estimatedTimeSeconds: Math.round(modelGroup.estimatedTime || gcodeFile.estimatedTime || 0),
                toolPaths: toolPathsOf(store.getState())
            };
        }
    });
}
