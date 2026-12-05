import { LEFT_EXTRUDER, RIGHT_EXTRUDER } from '../../../constants';
import { actions as printingActions } from '../../../flux/printing';
import { STEP_STAGE } from '../../manager/ProgressManager';
import i18n from '../../i18n';
import { agentProviders } from '../providers';
import { modelWarnings } from '../model-warnings';
import type { CommandRegistry } from '../registry';
import type { StoreLike } from '../wait';
import { pollFor, waitFor } from '../wait';
import { switchMode } from './app';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyState = any;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Store = StoreLike<AnyState> & { dispatch: (action: any) => any };

const presetSummary = (preset) => ({
    id: preset.definitionId,
    name: i18n._(preset.i18nName || preset.name),
    category: i18n._(preset.i18nCategory || preset.category),
    ...(preset.materialType ? { type: preset.materialType } : {})
});

const extruderStack = (extruder?: string) => (extruder === 'right' ? RIGHT_EXTRUDER : LEFT_EXTRUDER);

const modelsOf = (state: AnyState) => (state.printing.modelGroup?.models || []).map((model) => {
    const warnings = modelWarnings(model);
    return {
        id: model.modelID,
        name: model.modelName,
        visible: model.visible !== false,
        size: model.boundingBox ? {
            x: +(model.boundingBox.max.x - model.boundingBox.min.x).toFixed(2),
            y: +(model.boundingBox.max.y - model.boundingBox.min.y).toFixed(2),
            z: +(model.boundingBox.max.z - model.boundingBox.min.z).toFixed(2)
        } : null,
        ...(warnings.length ? { warnings } : {})
    };
});

const base64ToFile = (name: string, dataBase64: string): File => {
    const binary = atob(dataBase64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
        bytes[i] = binary.charCodeAt(i);
    }
    return new File([bytes], name);
};

export function registerPrintingCommands(registry: CommandRegistry, store: Store): void {
    const printing = () => store.getState().printing;

    // the printing page loads the material and quality presets when it opens
    const ensurePrinting = async () => {
        await switchMode(store, 'printing');
        await waitFor(store, (st) => (st.printing.materialDefinitions?.length && st.printing.qualityDefinitions?.length ? true : undefined),
            30000, 'the printing presets');
    };

    registry.register({
        id: 'printing.materials.list',
        label: 'List print materials',
        doc: 'The filament presets Luban has for the active machine and the ones selected per extruder. Ask the user which one is loaded.',
        cls: 'read',
        params: { type: 'object', properties: {} },
        handler: async () => {
            await ensurePrinting();
            const { materialDefinitions = [], defaultMaterialId, defaultMaterialIdRight } = printing();
            return {
                selected: { left: defaultMaterialId, right: defaultMaterialIdRight || null },
                materials: materialDefinitions.map(presetSummary)
            };
        }
    });

    registry.register<{ id: string; extruder?: string }>({
        id: 'printing.material.set',
        label: 'Set print material',
        doc: 'Select the filament preset (id from printing.materials.list) for the left (default) or right extruder.',
        cls: 'edit',
        params: {
            type: 'object',
            required: ['id'],
            properties: { id: { type: 'string' }, extruder: { type: 'string', enum: ['left', 'right'] } }
        },
        handler: async ({ id, extruder }) => {
            await ensurePrinting();
            const { materialDefinitions = [] } = printing();
            const preset = materialDefinitions.find((p) => p.definitionId === id);
            if (!preset) {
                throw new Error(`No material preset "${id}". Use printing.materials.list.`);
            }
            store.dispatch(printingActions.updateDefaultMaterialId(id, extruderStack(extruder)));
            return { material: presetSummary(preset), extruder: extruder || 'left' };
        }
    });

    registry.register({
        id: 'printing.quality.list',
        label: 'List print quality presets',
        doc: 'The print settings (quality) presets for the active machine, and the selected one.',
        cls: 'read',
        params: { type: 'object', properties: {} },
        handler: async () => {
            await ensurePrinting();
            const { qualityDefinitions = [], activePresetIds = {} } = printing();
            return {
                selected: activePresetIds[LEFT_EXTRUDER] || null,
                qualities: qualityDefinitions.map(presetSummary)
            };
        }
    });

    registry.register<{ id: string }>({
        id: 'printing.quality.set',
        label: 'Set print quality preset',
        doc: 'Select the print settings preset (id from printing.quality.list).',
        cls: 'edit',
        params: { type: 'object', required: ['id'], properties: { id: { type: 'string' } } },
        handler: async ({ id }) => {
            await ensurePrinting();
            const { qualityDefinitions = [] } = printing();
            const preset = qualityDefinitions.find((p) => p.definitionId === id);
            if (!preset) {
                throw new Error(`No quality preset "${id}". Use printing.quality.list.`);
            }
            store.dispatch(printingActions.updateActiveQualityPresetId(LEFT_EXTRUDER, id));
            return { quality: presetSummary(preset) };
        }
    });

    registry.register({
        id: 'printing.models.list',
        label: 'List models on the plate',
        doc: 'The models on the 3D printing plate with their size in mm.',
        cls: 'read',
        params: { type: 'object', properties: {} },
        handler: async () => ({ models: modelsOf(store.getState()) })
    });

    registry.register<{ name: string; dataBase64: string }>({
        id: 'printing.model.import',
        label: 'Import a model',
        doc: 'Add an STL, OBJ or 3MF file to the plate (adds to what is there). luban-mcp fills dataBase64 from a file path.',
        cls: 'edit',
        params: {
            type: 'object',
            required: ['name', 'dataBase64'],
            properties: { name: { type: 'string' }, dataBase64: { type: 'string' } }
        },
        handler: async ({ name, dataBase64 }) => {
            await switchMode(store, 'printing');
            const before = printing().modelGroup.models.length;
            await store.dispatch(printingActions.uploadModel([base64ToFile(name, dataBase64)]));
            await waitFor(store, (s) => (
                s.printing.stage === STEP_STAGE.PRINTING_LOAD_MODEL_COMPLETE && s.printing.modelGroup.models.length > before ? true : undefined
            ), 120000, `${name} to load`);
            return { models: modelsOf(store.getState()) };
        }
    });

    registry.register({
        id: 'printing.models.clear',
        label: 'Remove all models',
        doc: 'Remove every model from the plate (can be undone in Luban).',
        cls: 'edit',
        params: { type: 'object', properties: {} },
        handler: async () => {
            store.dispatch(printingActions.removeAllModels());
            return { models: modelsOf(store.getState()) };
        }
    });

    registry.register({
        id: 'printing.models.repair',
        label: 'Repair damaged models',
        doc: 'Repair every model whose mesh is damaged (the models list shows a warning for them).',
        cls: 'edit',
        params: { type: 'object', properties: {} },
        handler: async () => {
            await switchMode(store, 'printing');
            const damaged = printing().modelGroup.models.filter((model) => model.needRepair);
            if (!damaged.length) {
                return { models: modelsOf(store.getState()) };
            }
            damaged.forEach((model, i) => store.dispatch(printingActions.selectTargetModel(model, i > 0)));
            const { allPepaired: allRepaired } = await store.dispatch(printingActions.repairSelectedModels());
            store.dispatch(printingActions.unselectAllModels());
            return { models: modelsOf(store.getState()), ...(allRepaired ? {} : { warning: 'Luban could not repair every model.' }) };
        }
    });

    registry.register({
        id: 'printing.arrange',
        label: 'Arrange models',
        doc: 'Arrange all models on the plate automatically.',
        cls: 'edit',
        params: { type: 'object', properties: {} },
        handler: async () => {
            const progress = printing().progressStatesManager;
            store.dispatch(printingActions.arrangeAllModels());
            // the progress manager is marked done (2) or failed (3) after the last state update of the arrangement
            const finished = await pollFor(() => (progress.state === 2 || progress.state === 3 ? progress.state : undefined), 60000, 'the arrangement');
            if (finished === 3) {
                throw new Error('Luban could not arrange the models on the plate.');
            }
            const { showArrangeModelsError } = store.getState().appGlobal || {};
            if (showArrangeModelsError) {
                return { models: modelsOf(store.getState()), warning: 'Not every model fits on the plate; some were placed outside it.' };
            }
            return { models: modelsOf(store.getState()) };
        }
    });

    registry.register({
        id: 'printing.slice',
        label: 'Slice',
        doc: 'Slice the visible models with the selected material and quality. Returns the G-code file, estimated time (s) and filament use.',
        cls: 'edit',
        params: { type: 'object', properties: {} },
        handler: async () => {
            await switchMode(store, 'printing');
            const models = printing().modelGroup.models.filter((model) => model.visible !== false);
            if (!models.length) {
                throw new Error('There is no visible model on the plate to slice.');
            }
            const thumbnailOf = await waitFor(store, () => agentProviders.get('printing.thumbnail'), 10000, 'the printing page');
            const previous = printing().gcodeFile;
            store.dispatch(printingActions.generateGcode(thumbnailOf()));
            const outcome = await waitFor(store, (s) => {
                if (s.printing.stage === STEP_STAGE.PRINTING_SLICE_FAILED) {
                    return 'failed';
                }
                return s.printing.gcodeFile && s.printing.gcodeFile !== previous ? 'done' : undefined;
            }, 15 * 60 * 1000, 'the slice');
            if (outcome === 'failed') {
                throw new Error('Slicing failed in Luban. Check the models (repair) and the settings.');
            }
            // the sliced preview (layers on the plate) follows; a screenshot right after the slice should show it
            const previewShown = await waitFor(store, (st) => {
                if (st.printing.stage === STEP_STAGE.PRINTING_PREVIEW_FAILED) {
                    return false;
                }
                return st.printing.displayedType === 'gcode' ? true : undefined;
            }, 60000, 'the G-code preview').catch(() => false);
            const { gcodeFile, printTime, filamentLength, filamentWeight } = printing();
            return {
                gcodeFile: gcodeFile.uploadName,
                printTimeSeconds: Math.round(printTime || 0),
                filamentLengthM: filamentLength ?? null,
                filamentWeightG: filamentWeight ?? null,
                previewShown
            };
        }
    });
}
