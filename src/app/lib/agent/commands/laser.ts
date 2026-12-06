import i18n from '../../i18n';
import type { CommandRegistry } from '../registry';
import { actions as editorActions } from '../../../flux/editor';
import { applyToolDefinition } from '../../../toolpaths/apply-tool-definition';
import { waitFor } from '../wait';
import { editorOf, Store } from './editor';
import { laserOverrides, ToolPathParams } from './laser-overrides';

const MODES = ['vector', 'greyscale', 'bw', 'halftone'];

interface MaterialTestParams {
    rows?: number;
    columns?: number;
    squareWidthMm?: number;
    squareHeightMm?: number;
    speedMinMmPerMin?: number;
    speedMaxMmPerMin?: number;
    powerMinPercent?: number;
    powerMaxPercent?: number;
    pathType?: string;
    passes?: number;
}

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

    registry.register<{ id: string; x?: number; y?: number; widthMm?: number; heightMm?: number; rotationDeg?: number }>({
        id: 'laser.model.transform',
        label: 'Move, size or turn an object',
        doc: 'Change one object on the laser canvas (id from laser.models.list): x / y = its center in mm (as the list shows it), '
            + 'widthMm or heightMm (the other follows in proportion; both to stretch), rotationDeg (counter-clockwise). '
            + 'Regenerate the G-code afterwards.',
        cls: 'edit',
        params: {
            type: 'object',
            required: ['id'],
            properties: {
                id: { type: 'string' },
                x: { type: 'number' },
                y: { type: 'number' },
                widthMm: { type: 'number', minimum: 0.1, maximum: 2000 },
                heightMm: { type: 'number', minimum: 0.1, maximum: 2000 },
                rotationDeg: { type: 'number', minimum: -360, maximum: 360 }
            }
        },
        handler: async ({ id, ...change }) => laser.transformModel(id, change)
    });

    registry.register({
        id: 'laser.models.clear',
        label: 'Remove all laser objects',
        doc: 'Remove every object from the laser canvas (can be undone in Luban).',
        cls: 'edit',
        params: { type: 'object', properties: {} },
        handler: async () => laser.clearModels()
    });

    registry.register<ToolPathParams>({
        id: 'laser.toolpath.create',
        label: 'Create a laser toolpath',
        doc: 'Create one toolpath for all objects on the canvas with a preset from laser.presets.list (the material, operation and '
            + 'thickness). Optional changes to the preset: pathType (path = cut or trace the lines, fill = engrave the area), '
            + 'speedMmPerMin, powerPercent, passes and passDepthMm (path: several passes, each lower by passDepthMm), fillIntervalMm '
            + '(fill: line spacing). Use laser.material_test.create to find speed and power for a new material.',
        cls: 'edit',
        params: {
            type: 'object',
            required: ['preset'],
            properties: {
                preset: { type: 'string' },
                pathType: { type: 'string', enum: ['path', 'fill'] },
                speedMmPerMin: { type: 'number', minimum: 1, maximum: 36000 },
                powerPercent: { type: 'number', minimum: 0, maximum: 100 },
                passes: { type: 'integer', minimum: 1, maximum: 50 },
                passDepthMm: { type: 'number', minimum: 0, maximum: 10 },
                fillIntervalMm: { type: 'number', minimum: 0.01, maximum: 10 }
            }
        },
        handler: async ({ preset, ...changes }) => {
            const { toolPaths, definition } = await laser.createToolPath(preset, laserOverrides(changes));
            return { toolPaths, preset: presetSummary(definition) };
        }
    });

    registry.register<MaterialTestParams>({
        id: 'laser.material_test.create',
        label: 'Create a laser material test',
        doc: 'Put Luban\'s material test on the laser canvas: a grid of squares, speed rising per row (speedMinMmPerMin to '
            + 'speedMaxMmPerMin) and power per column (powerMinPercent to powerMaxPercent), labelled, with its toolpaths. Generate the '
            + 'G-code and run it on a scrap of the material; the user then picks the best square. Defaults: 5 x 5 squares of 5 mm, '
            + 'speed 600-7200, power 10-100 %, 1 pass, fill. Use an empty canvas (laser.models.clear first).',
        cls: 'edit',
        params: {
            type: 'object',
            properties: {
                rows: { type: 'integer', minimum: 1, maximum: 10 },
                columns: { type: 'integer', minimum: 1, maximum: 10 },
                squareWidthMm: { type: 'number', minimum: 1, maximum: 100 },
                squareHeightMm: { type: 'number', minimum: 1, maximum: 100 },
                speedMinMmPerMin: { type: 'number', minimum: 1, maximum: 36000 },
                speedMaxMmPerMin: { type: 'number', minimum: 1, maximum: 36000 },
                powerMinPercent: { type: 'number', minimum: 0, maximum: 100 },
                powerMaxPercent: { type: 'number', minimum: 0, maximum: 100 },
                pathType: { type: 'string', enum: ['path', 'fill'] },
                passes: { type: 'integer', minimum: 1, maximum: 50 }
            }
        },
        handler: async (p) => {
            await laser.ensure();
            const definition = laser.editor().toolDefinitions.find((d) => d.definitionId === 'material_test.default_engraving');
            if (!definition) {
                throw new Error('Luban has no material test preset for this laser module.');
            }
            const grid = {
                rectRows: p.rows ?? 5,
                rectCols: p.columns ?? 5,
                rectWidth: p.squareWidthMm ?? 5,
                rectHeight: p.squareHeightMm ?? 5,
                speedMin: p.speedMinMmPerMin ?? 600,
                speedMax: p.speedMaxMmPerMin ?? 7200,
                powerMin: p.powerMinPercent ?? 10,
                powerMax: p.powerMaxPercent ?? 100
            };
            if (grid.speedMin > grid.speedMax || grid.powerMin > grid.powerMax) {
                throw new Error('The minimum speed and power must not be above the maximum.');
            }
            const { gcodeConfig, toolParams } = applyToolDefinition('laser', { gcodeConfig: {} }, definition);
            Object.assign(gcodeConfig, laserOverrides({ pathType: p.pathType, passes: p.passes }));
            const before = laser.editor().modelGroup.getModels().length;
            await store.dispatch(editorActions.createElementAndGenToolPath('laser', grid, gcodeConfig, toolParams));
            await waitFor(store, (s) => (s.laser.modelGroup.getModels().length > before ? true : undefined), 60000, 'the material test');
            return { grid, models: laser.modelsOf().length, toolPaths: laser.toolPathsOf() };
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
