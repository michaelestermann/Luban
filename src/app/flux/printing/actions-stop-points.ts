import { Mesh } from 'three';
import { v4 as uuid } from 'uuid';

import api from '../../api';
import { HEAD_PRINTING } from '../../constants';
import log from '../../lib/log';
import { findStopPointSuggestions } from '../../lib/stop-point-suggestions';
import ThreeGroup from '../../models/ThreeGroup';
import ThreeModel from '../../models/ThreeModel';
import { actions as projectActions } from '../project';
import baseActions from './actions-base';

export interface StopPoint {
    id: string;
    height: number;
    note: string;
    fromSuggestion: boolean;
}

export interface StopPointLayers {
    // the top of every layer of the sliced G-code and the layer number the preview knows it by
    heights: number[];
    numbers: number[];
}

const WRITE_DELAY = 300;
let writeTimer: ReturnType<typeof setTimeout> = null;
let writing: Promise<void> = Promise.resolve();

function printedMeshes(modelGroup): Mesh[] {
    const meshes: Mesh[] = [];
    for (const model of modelGroup.getVisibleModels()) {
        const parts = model instanceof ThreeGroup ? model.children : [model];
        for (const part of parts) {
            if (part instanceof ThreeModel && part.type !== 'primeTower' && !part.supportTag && part.visible) {
                meshes.push(part.meshObject as Mesh);
            }
        }
    }
    return meshes;
}

// the height of the model's bottom in the G-code: the raft below it, whose layers come before layer 0
function modelBottom({ heights, numbers }: StopPointLayers): number {
    const first = numbers.indexOf(0);
    if (first <= 0) {
        return 0;
    }
    const thickness = heights[first + 1] !== undefined ? heights[first + 1] - heights[first] : heights[first] - heights[first - 1];
    return heights[first] - thickness;
}

export function nearestLayerHeight(layers: StopPointLayers, height: number): number {
    if (!layers?.heights.length) {
        return height;
    }
    return layers.heights.reduce((best, z) => (Math.abs(z - height) < Math.abs(best - height) ? z : best), layers.heights[0]);
}

const getPrinting = (getState) => getState().printing;

const write = () => async (dispatch, getState) => {
    const { gcodeFile, stopPoints } = getPrinting(getState);
    if (!gcodeFile) {
        return;
    }
    try {
        const { body } = await api.setStopPoints({
            gcodeFilename: gcodeFile.uploadName,
            stopPoints: stopPoints.map(({ height, note }) => ({ height, note })),
        }) as { body: { layerHeights: number[], layerNumbers: number[], size: number } };
        const current = getPrinting(getState).gcodeFile;
        if (current?.uploadName !== gcodeFile.uploadName) {
            return;
        }
        dispatch(baseActions.updateState({
            // the stop points go with the file to the workspace, which shows their notes when the print pauses
            gcodeFile: { ...current, size: body.size, stopPoints: stopPoints.map(({ height, note }) => ({ height, note })) },
            stopPointLayers: { heights: body.layerHeights, numbers: body.layerNumbers },
        }));
    } catch (e) {
        log.error('Failed to write the stop points', e);
    }
};

const actions = {
    /**
     * Writes the stop points into the sliced G-code a moment after the last change. flushStopPoints waits for it.
     */
    writeStopPoints: (delay = WRITE_DELAY) => (dispatch) => {
        clearTimeout(writeTimer);
        writeTimer = setTimeout(() => {
            writeTimer = null;
            writing = writing.then(() => dispatch(write()));
        }, delay);
    },

    flushStopPoints: () => async (dispatch) => {
        if (writeTimer) {
            clearTimeout(writeTimer);
            writeTimer = null;
            writing = writing.then(() => dispatch(write()));
        }
        await writing;
    },

    // a new G-code: its layers are read again, and the stop points written into it
    onGcodeSliced: () => (dispatch, getState) => {
        const { stopPoints, stopPointMode } = getPrinting(getState);
        dispatch(baseActions.updateState({ stopPointLayers: null, stopPointSuggestions: [] }));
        if (stopPoints.length || stopPointMode) {
            dispatch(actions.writeStopPoints(0));
        }
    },

    openStopPoints: () => async (dispatch, getState) => {
        dispatch(baseActions.updateState({ stopPointMode: true, editingStopPointId: null }));
        if (!getPrinting(getState).stopPointLayers) {
            dispatch(actions.writeStopPoints(0));
            await dispatch(actions.flushStopPoints());
        }
        dispatch(actions.findSuggestions());
    },

    closeStopPoints: () => (dispatch) => {
        dispatch(baseActions.updateState({ stopPointMode: false, editingStopPointId: null }));
    },

    findSuggestions: () => (dispatch, getState) => {
        const { modelGroup, stopPointLayers } = getPrinting(getState);
        if (!stopPointLayers) {
            return;
        }
        try {
            const suggestions = findStopPointSuggestions(printedMeshes(modelGroup), stopPointLayers.heights, modelBottom(stopPointLayers));
            dispatch(baseActions.updateState({ stopPointSuggestions: suggestions }));
        } catch (e) {
            log.error('Failed to find stop point suggestions', e);
        }
    },

    addStopPoint: (height: number, fromSuggestion = false, note = '') => (dispatch, getState) => {
        const { stopPoints, stopPointLayers } = getPrinting(getState);
        const snapped = nearestLayerHeight(stopPointLayers, height);
        const existing = stopPoints.find((stopPoint) => Math.abs(stopPoint.height - snapped) < 1e-6);
        if (existing) {
            dispatch(baseActions.updateState({ editingStopPointId: existing.id }));
            return;
        }
        const stopPoint: StopPoint = { id: uuid(), height: snapped, note, fromSuggestion };
        dispatch(actions.setStopPoints([...stopPoints, stopPoint].sort((a, b) => a.height - b.height)));
        dispatch(baseActions.updateState({ editingStopPointId: stopPoint.id }));
    },

    updateStopPoint: (id: string, changes: Partial<StopPoint>) => (dispatch, getState) => {
        const { stopPoints, stopPointLayers } = getPrinting(getState);
        const update = { ...changes };
        if (update.height !== undefined) {
            update.height = nearestLayerHeight(stopPointLayers, update.height);
        }
        dispatch(actions.setStopPoints(
            stopPoints.map((stopPoint) => (stopPoint.id === id ? { ...stopPoint, ...update } : stopPoint))
                .sort((a, b) => a.height - b.height)
        ));
    },

    removeStopPoint: (id: string) => (dispatch, getState) => {
        const { stopPoints, editingStopPointId } = getPrinting(getState);
        dispatch(actions.setStopPoints(stopPoints.filter((stopPoint) => stopPoint.id !== id)));
        if (editingStopPointId === id) {
            dispatch(baseActions.updateState({ editingStopPointId: null }));
        }
    },

    editStopPoint: (id: string | null) => (dispatch) => {
        dispatch(baseActions.updateState({ editingStopPointId: id }));
    },

    setStopPoints: (stopPoints: StopPoint[]) => (dispatch) => {
        dispatch(baseActions.updateState({ stopPoints }));
        dispatch(actions.writeStopPoints());
        dispatch(projectActions.autoSaveEnvironment(HEAD_PRINTING));
    },
};

export default actions;
