import i18n from '../../i18n';
import type { CommandRegistry } from '../registry';
import { editorOf, Store } from './editor';

const PATH_TYPES = ['path', 'outline', 'inside', 'pocket', 'drill'];

const setting = (tool, key) => tool.settings?.[key]?.default_value;

export const toolSummary = (tool) => ({
    id: tool.definitionId,
    name: i18n._(tool.i18nName || tool.name),
    material: i18n._(tool.i18nCategory || tool.category),
    toolType: setting(tool, 'tool_type'),
    diameterMm: setting(tool, 'diameter'),
    angle: setting(tool, 'angle'),
    workSpeed: setting(tool, 'work_speed'),
    plungeSpeed: setting(tool, 'plunge_speed'),
    stepDownMm: setting(tool, 'step_down'),
    stepOverMm: setting(tool, 'step_over')
});

export function registerCncCommands(registry: CommandRegistry, store: Store): void {
    const cnc = editorOf(store, 'cnc');

    registry.register({
        id: 'cnc.tools.list',
        label: 'List CNC tools',
        doc: 'The CNC tool presets: material, bit (flat end mill, ball end mill, V-bit) with diameter, and the speeds and step down for '
            + 'that material. Ask the user which material and which bit is in the spindle.',
        cls: 'read',
        params: { type: 'object', properties: {} },
        handler: async () => {
            await cnc.ensure();
            return { toolHead: store.getState().machine.toolHead?.cncToolhead || null, tools: cnc.editor().toolDefinitions.map(toolSummary) };
        }
    });

    registry.register({
        id: 'cnc.models.list',
        label: 'List objects on the CNC canvas',
        doc: 'The objects on the CNC canvas with position and size in mm.',
        cls: 'read',
        params: { type: 'object', properties: {} },
        handler: async () => ({ models: cnc.modelsOf() })
    });

    registry.register<{ name: string; dataBase64: string; mode?: string }>({
        id: 'cnc.image.import',
        label: 'Import an SVG or image for CNC',
        doc: 'Add an SVG (vector: cut or carve its lines and shapes) or a bitmap (greyscale: carved as a relief) to the CNC canvas. '
            + 'luban-mcp fills dataBase64 from `path`.',
        cls: 'edit',
        params: {
            type: 'object',
            required: ['name', 'dataBase64'],
            properties: { name: { type: 'string' }, dataBase64: { type: 'string' }, mode: { type: 'string', enum: ['vector', 'greyscale'] } }
        },
        handler: async ({ name, dataBase64, mode }) => cnc.importImage(name, dataBase64, mode || (/\.(svg|dxf)$/i.test(name) ? 'vector' : 'greyscale'))
    });

    registry.register<{ id: string; x?: number; y?: number; widthMm?: number; heightMm?: number; rotationDeg?: number }>({
        id: 'cnc.model.transform',
        label: 'Move, size or turn an object',
        doc: 'Change one object on the cnc canvas (id from cnc.models.list): x / y = its center in mm (as the list shows it), '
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
        handler: async ({ id, ...change }) => cnc.transformModel(id, change)
    });

    registry.register({
        id: 'cnc.models.clear',
        label: 'Remove all CNC objects',
        doc: 'Remove every object from the CNC canvas (can be undone in Luban).',
        cls: 'edit',
        params: { type: 'object', properties: {} },
        handler: async () => cnc.clearModels()
    });

    registry.register<{ tool: string; pathType?: string; targetDepthMm: number; tabs?: boolean }>({
        id: 'cnc.toolpath.create',
        label: 'Create a CNC toolpath',
        doc: 'Create one toolpath for all objects with a tool from cnc.tools.list. pathType (vector objects): path = carve on the line, '
            + 'outline = cut around the outside, inside = cut out the inside, pocket = clear the area, drill = drill each closed shape. '
            + 'targetDepthMm: how deep to carve; to cut through, the material thickness (ask the user). tabs keeps cut-out parts attached.',
        cls: 'edit',
        params: {
            type: 'object',
            required: ['tool', 'targetDepthMm'],
            properties: {
                tool: { type: 'string' },
                pathType: { type: 'string', enum: PATH_TYPES },
                targetDepthMm: { type: 'number', minimum: 0.01, maximum: 100 },
                tabs: { type: 'boolean' }
            }
        },
        handler: async ({ tool, pathType, targetDepthMm, tabs }) => {
            const overrides: Record<string, unknown> = { targetDepth: targetDepthMm };
            if (pathType) {
                overrides.pathType = pathType;
            }
            if (tabs !== undefined) {
                overrides.enableTab = tabs;
            }
            const { toolPaths, definition } = await cnc.createToolPath(tool, overrides);
            return { toolPaths, tool: toolSummary(definition) };
        }
    });

    registry.register({
        id: 'cnc.toolpaths.list',
        label: 'List CNC toolpaths',
        doc: 'The toolpaths (operations) of the CNC project with their tool, method and depth.',
        cls: 'read',
        params: { type: 'object', properties: {} },
        handler: async () => ({ toolPaths: cnc.toolPathsOf() })
    });

    registry.register({
        id: 'cnc.toolpaths.clear',
        label: 'Remove all CNC toolpaths',
        doc: 'Remove every toolpath (the objects stay).',
        cls: 'edit',
        params: { type: 'object', properties: {} },
        handler: async () => cnc.clearToolPaths()
    });

    registry.register({
        id: 'cnc.gcode.generate',
        label: 'Generate CNC G-code',
        doc: 'Preview the toolpaths and generate the G-code. Returns the file and the estimated time.',
        cls: 'edit',
        params: { type: 'object', properties: {} },
        handler: async () => cnc.generateGcode()
    });
}
