import { actions as editorActions } from '../../../flux/editor';
import { applyToolDefinition } from '../../../toolpaths/apply-tool-definition';
import { goToStep } from '../../../ui/pages/CncLaserShared/editor-step-actions';
import { STEP_STAGE } from '../../manager/ProgressManager';
import type { StoreLike } from '../wait';
import { waitFor } from '../wait';
import { switchMode } from './app';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyState = any;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Store = StoreLike<AnyState> & { dispatch: (action: any) => any };
export type EditorHead = 'laser' | 'cnc';

const round2 = (n: unknown) => Math.round(Number(n || 0) * 100) / 100;

export const base64ToFile = (name: string, dataBase64: string): File => {
    const binary = atob(dataBase64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
        bytes[i] = binary.charCodeAt(i);
    }
    const type = /\.svg$/i.test(name) ? 'image/svg+xml' : '';
    return new File([bytes], name, { type });
};

/** The laser and CNC editors share their canvas, toolpaths and G-code step; these work on either. */
export function editorOf(store: Store, head: EditorHead) {
    const editor = () => store.getState()[head];

    const modelsOf = () => (editor().modelGroup?.getModels() || []).map((model) => ({
        id: model.modelID,
        name: model.modelName,
        mode: model.mode,
        visible: model.visible !== false,
        positionMm: { x: round2(model.transformation?.positionX), y: round2(model.transformation?.positionY) },
        sizeMm: { width: round2(model.transformation?.width), height: round2(model.transformation?.height) }
    }));

    const toolPathsOf = () => (editor().toolPathGroup?.toolPaths || []).map((toolPath) => ({
        id: toolPath.id,
        name: toolPath.name,
        type: toolPath.type,
        preset: toolPath.toolParams?.definitionId || null,
        ...(head === 'cnc' ? { pathType: toolPath.gcodeConfig?.pathType, targetDepthMm: toolPath.gcodeConfig?.targetDepth } : {}),
        ...(head === 'laser' ? {
            pathType: toolPath.gcodeConfig?.pathType,
            speedMmPerMin: toolPath.gcodeConfig?.workSpeed,
            powerPercent: toolPath.gcodeConfig?.fixedPower,
            passes: toolPath.gcodeConfig?.multiPasses
        } : {}),
        models: [...(toolPath.modelMap?.keys() || [])].length,
        visible: toolPath.visible
    }));

    // the page loads the presets and builds the canvas when it opens
    const ensure = async () => {
        await switchMode(store, head);
        await waitFor(store, (s) => (s[head].toolDefinitions?.length && s[head].SVGActions?.svgContentGroup ? true : undefined),
            30000, `the ${head} page`);
    };

    const importImage = async (name: string, dataBase64: string, mode: string) => {
        await ensure();
        const before = editor().modelGroup.getModels().length;
        let failure: string | null = null;
        store.dispatch(editorActions.uploadImage(head, base64ToFile(name, dataBase64), mode, (err) => {
            failure = err?.message || String(err);
        }, true, undefined));
        await waitFor(store, (s) => {
            if (failure || s[head].stage === STEP_STAGE.CNC_LASER_UPLOAD_IMAGE_FAILED) {
                return true;
            }
            return s[head].modelGroup.getModels().length > before ? true : undefined;
        }, 120000, `${name} to load`);
        if (failure || editor().modelGroup.getModels().length <= before) {
            throw new Error(`Luban could not load ${name}${failure ? `: ${failure}` : ''}.`);
        }
        return { models: modelsOf() };
    };

    const clearModels = async () => {
        await ensure();
        if (editor().modelGroup.getModels().length) {
            await store.dispatch(editorActions.selectAllElements(head));
            store.dispatch(editorActions.removeSelectedModel(head));
        }
        return { models: modelsOf() };
    };

    /** One toolpath for every object, with a preset's settings and then `overrides` (G-code config keys). */
    const createToolPath = async (presetId: string, overrides: Record<string, unknown> = {}) => {
        await ensure();
        const definition = editor().toolDefinitions.find((d) => d.definitionId === presetId);
        if (!definition) {
            throw new Error(`No ${head} preset "${presetId}". Use ${head === 'laser' ? 'laser.presets.list' : 'cnc.tools.list'}.`);
        }
        if (!editor().modelGroup.getModels().length) {
            throw new Error(`There is nothing on the ${head} canvas. Import an SVG or image first.`);
        }
        await store.dispatch(editorActions.selectAllElements(head));
        const toolPath = store.dispatch(editorActions.createToolPath(head));
        if (!toolPath) {
            throw new Error('Luban could not create one toolpath for these objects (they must be of one type: all vector or all bitmap).');
        }
        const configured = applyToolDefinition(head, toolPath, definition);
        await store.dispatch(editorActions.saveToolPath(head, { ...configured, gcodeConfig: { ...configured.gcodeConfig, ...overrides } }));
        await store.dispatch(editorActions.changeActiveToolListDefinition(head, definition.definitionId, definition.name));
        return { toolPaths: toolPathsOf(), definition };
    };

    const clearToolPaths = async () => {
        const ids = editor().toolPathGroup.toolPaths.map((toolPath) => toolPath.id);
        if (ids.length) {
            store.dispatch(editorActions.deleteToolPath(head, ids));
        }
        return { toolPaths: toolPathsOf() };
    };

    const generateGcode = async () => {
        await ensure();
        if (!editor().toolPathGroup.toolPaths.length) {
            throw new Error(`There is no toolpath. Create one first (${head}.toolpath.create).`);
        }
        const previous = editor().gcodeFile;
        await store.dispatch(goToStep(head, 'gcode'));
        const outcome = await waitFor(store, (s) => {
            if (s[head].stage === STEP_STAGE.CNC_LASER_GENERATE_GCODE_FAILED || s[head].previewFailed) {
                return 'failed';
            }
            return s[head].gcodeFile && s[head].gcodeFile !== previous && !s[head].isGcodeGenerating ? 'done' : undefined;
        }, 10 * 60 * 1000, `the ${head} G-code`);
        if (outcome === 'failed') {
            throw new Error(`Luban could not generate the ${head} G-code. Check the toolpath settings.`);
        }
        const { gcodeFile, modelGroup } = editor();
        return {
            gcodeFile: gcodeFile.uploadName,
            estimatedTimeSeconds: Math.round(modelGroup.estimatedTime || gcodeFile.estimatedTime || 0),
            toolPaths: toolPathsOf()
        };
    };

    /**
     * Moves, sizes or turns one object as the Position & Size panel does. x / y: its center as modelsOf reports it (mm,
     * y up); widthMm / heightMm keep the proportions unless both are given; rotationDeg counter-clockwise.
     */
    const transformModel = async (id: string, change: { x?: number; y?: number; widthMm?: number; heightMm?: number; rotationDeg?: number }) => {
        await ensure();
        const { modelGroup, SVGActions } = editor();
        const model = modelGroup.getModel(id);
        if (!model) {
            throw new Error(`No object "${id}" on the ${head} canvas. Use ${head}.models.list.`);
        }
        await store.dispatch(editorActions.selectTargetModel(head, model, false, true));
        const elements = () => editor().SVGActions.getSelectedElements();
        const tr = () => SVGActions.getSelectedElementsTransformation();
        if (change.widthMm !== undefined || change.heightMm !== undefined) {
            const { width, height, scaleX, scaleY } = tr();
            const w = width * Math.abs(scaleX);
            const h = height * Math.abs(scaleY);
            const newWidth = change.widthMm ?? (w * change.heightMm) / h;
            const newHeight = change.heightMm ?? (h * change.widthMm) / w;
            await store.dispatch(editorActions.resizeElementsImmediately(head, elements(), { newWidth, newHeight }));
        }
        if (change.rotationDeg !== undefined) {
            await store.dispatch(editorActions.rotateElementsImmediately(head, elements(), { newAngle: -change.rotationDeg }));
        }
        if (change.x !== undefined) {
            const current = Number(modelGroup.getModel(id).transformation.positionX || 0);
            await store.dispatch(editorActions.moveElementsImmediately(head, elements(), { newX: tr().x + (change.x - current) }));
        }
        if (change.y !== undefined) {
            const current = Number(modelGroup.getModel(id).transformation.positionY || 0);
            // the canvas y points down
            await store.dispatch(editorActions.moveElementsImmediately(head, elements(), { newY: tr().y - (change.y - current) }));
        }
        return { models: modelsOf() };
    };

    return { editor, ensure, modelsOf, toolPathsOf, importImage, clearModels, createToolPath, clearToolPaths, generateGcode, transformModel };
}
