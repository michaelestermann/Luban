import i18n from '../../i18n';
import type { CommandRegistry } from '../registry';
import { editorOf, Store } from './editor';

const MODES = ['vector', 'greyscale', 'bw', 'halftone'];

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

export function registerLaserCommands(registry: CommandRegistry, store: Store): void {
    const laser = editorOf(store, 'laser');

    registry.register({
        id: 'laser.presets.list',
        label: 'List laser material presets',
        doc: 'The laser presets for the active laser module: material (category), name (operation and thickness), path type '
            + '(path = cut or line engrave, fill = area engrave), speed, power and passes. Ask the user which material and thickness they use.',
        cls: 'read',
        params: { type: 'object', properties: {} },
        handler: async () => {
            await laser.ensure();
            return { toolHead: store.getState().machine.toolHead?.laserToolhead || null, presets: laser.editor().toolDefinitions.map(presetSummary) };
        }
    });

    registry.register({
        id: 'laser.models.list',
        label: 'List objects on the laser canvas',
        doc: 'The objects on the laser canvas with position and size in mm.',
        cls: 'read',
        params: { type: 'object', properties: {} },
        handler: async () => ({ models: laser.modelsOf() })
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
        handler: async ({ name, dataBase64, mode }) => laser.importImage(name, dataBase64, mode || (/\.(svg|dxf)$/i.test(name) ? 'vector' : 'greyscale'))
    });

    registry.register({
        id: 'laser.models.clear',
        label: 'Remove all laser objects',
        doc: 'Remove every object from the laser canvas (can be undone in Luban).',
        cls: 'edit',
        params: { type: 'object', properties: {} },
        handler: async () => laser.clearModels()
    });

    registry.register<{ preset: string }>({
        id: 'laser.toolpath.create',
        label: 'Create a laser toolpath',
        doc: 'Create one toolpath for all objects on the canvas with a preset from laser.presets.list (the material, operation and thickness).',
        cls: 'edit',
        params: { type: 'object', required: ['preset'], properties: { preset: { type: 'string' } } },
        handler: async ({ preset }) => {
            const { toolPaths, definition } = await laser.createToolPath(preset);
            return { toolPaths, preset: presetSummary(definition) };
        }
    });

    registry.register({
        id: 'laser.toolpaths.list',
        label: 'List laser toolpaths',
        doc: 'The toolpaths (operations) of the laser project with their preset.',
        cls: 'read',
        params: { type: 'object', properties: {} },
        handler: async () => ({ toolPaths: laser.toolPathsOf() })
    });

    registry.register({
        id: 'laser.toolpaths.clear',
        label: 'Remove all laser toolpaths',
        doc: 'Remove every toolpath (the objects stay).',
        cls: 'edit',
        params: { type: 'object', properties: {} },
        handler: async () => laser.clearToolPaths()
    });

    registry.register({
        id: 'laser.gcode.generate',
        label: 'Generate laser G-code',
        doc: 'Preview the toolpaths and generate the G-code (the stepper\'s "3 G-code" step). Returns the file and the estimated time.',
        cls: 'edit',
        params: { type: 'object', properties: {} },
        handler: async () => laser.generateGcode()
    });
}
