import classNames from 'classnames';
import React, { useCallback, useMemo, useRef } from 'react';
import { shallowEqual, useDispatch, useSelector } from 'react-redux';

import { actions as printingActions } from '../../../flux/printing';
import stopPointActions, { StopPoint, StopPointLayers } from '../../../flux/printing/actions-stop-points';
import i18n from '../../../lib/i18n';
import { StopPointSuggestion } from '../../../lib/stop-point-suggestions';
import { PauseIcon, SuggestionIcon } from './icons';
import { currentLayerHeight, layerOfHeight, previewLayerAt, stepLayer } from './layers';
import styles from './styles.styl';
import type { RootState } from '../../../flux/index.def';

const TRACK_HEIGHT = 424;
const MIN_TICK_SPACING = 6;
const STEPS = [0.1, 0.2, 0.5, 1, 2, 5, 10, 20, 50];

function tickStep(top: number) {
    return STEPS.find((step) => (TRACK_HEIGHT * step) / top >= MIN_TICK_SPACING) || 100;
}

declare interface MarkerProps {
    height: number;
    top: number;
    suggestion?: boolean;
    label: string;
    onClick: () => void;
}

const Marker: React.FC<MarkerProps> = ({ height, top, suggestion, label, onClick }) => (
    <button
        type="button"
        aria-label={label}
        title={label}
        className={classNames(styles['ruler-marker'], suggestion && styles['ruler-marker-suggestion'])}
        style={{ top: `${(1 - height / top) * 100}%` }}
        onClick={onClick}
    >
        {suggestion ? <SuggestionIcon /> : <PauseIcon />}
        <svg width="22" height="10" viewBox="0 0 22 10" aria-hidden="true">
            <line x1="0" y1="5" x2="16" y2="5" strokeWidth="1.5" strokeDasharray={suggestion ? '3 2' : undefined} />
            <path d="M15 1 L22 5 L15 9 Z" />
        </svg>
    </button>
);

/**
 * The layer ruler of the stop points: a scale in mm with the stop points and suggestions pointing at it, and a pointer
 * dragged along it, for the current layer of the preview or the stop point being edited.
 */
const StopPointRuler: React.FC = () => {
    const dispatch = useDispatch();
    const layers = useSelector((state: RootState) => state.printing.stopPointLayers, shallowEqual) as StopPointLayers;
    const stopPoints = useSelector((state: RootState) => state.printing.stopPoints, shallowEqual) as StopPoint[];
    const suggestions = useSelector((state: RootState) => state.printing.stopPointSuggestions, shallowEqual) as StopPointSuggestion[];
    const editingId = useSelector((state: RootState) => state.printing.editingStopPointId) as string;
    const layerRangeDisplayed = useSelector((state: RootState) => state.printing.layerRangeDisplayed, shallowEqual) as number[];
    const track = useRef<HTMLDivElement>(null);

    const editing = stopPoints.find((stopPoint) => stopPoint.id === editingId);
    const top = layers?.heights.length ? layers.heights[layers.heights.length - 1] : 0;
    const pointerHeight = editing ? editing.height : currentLayerHeight(layers, layerRangeDisplayed);

    const ticks = useMemo(() => {
        if (!top) {
            return [];
        }
        const step = tickStep(top);
        const every = [0.5, 5, 50].includes(step) ? 4 : 5;
        return Array.from({ length: Math.floor(top / step + 1e-6) + 1 }, (_, i) => ({ height: i * step, major: i % every === 0 }));
    }, [top]);

    const heightAt = useCallback((clientY: number) => {
        const rect = track.current.getBoundingClientRect();
        const ratio = Math.min(1, Math.max(0, (rect.bottom - clientY) / rect.height));
        return ratio * top;
    }, [top]);

    const moveTo = useCallback((height: number) => {
        if (editing) {
            dispatch(stopPointActions.updateStopPoint(editing.id, { height }));
            dispatch(printingActions.showGcodeLayers([layerRangeDisplayed[0], previewLayerAt(layers, height)]));
        } else {
            dispatch(printingActions.showGcodeLayers([layerRangeDisplayed[0], previewLayerAt(layers, height)]));
        }
    }, [dispatch, editing, layers, layerRangeDisplayed]);

    const onPointerDown = useCallback((event: React.PointerEvent) => {
        if (!top) {
            return;
        }
        event.preventDefault();
        const target = event.currentTarget as HTMLElement;
        target.setPointerCapture(event.pointerId);
        moveTo(heightAt(event.clientY));
        const onMove = (e: PointerEvent) => moveTo(heightAt(e.clientY));
        const onUp = () => {
            target.removeEventListener('pointermove', onMove);
            target.removeEventListener('pointerup', onUp);
        };
        target.addEventListener('pointermove', onMove);
        target.addEventListener('pointerup', onUp);
    }, [top, moveTo, heightAt]);

    const onKeyDown = useCallback((event: React.KeyboardEvent) => {
        const direction = { ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1 }[event.key] as 1 | -1;
        if (direction) {
            event.preventDefault();
            moveTo(stepLayer(layers, pointerHeight, direction));
        }
    }, [moveTo, layers, pointerHeight]);

    if (!layers || !top) {
        return null;
    }

    const taken = new Set(stopPoints.map((stopPoint) => stopPoint.height));
    return (
        <div className={styles.ruler}>
            <div className={styles['ruler-track']} ref={track}>
                <div className={styles['ruler-line']} />
                <div className={styles['ruler-hit']} onPointerDown={onPointerDown} />
                {ticks.map(({ height, major }) => (
                    <React.Fragment key={height}>
                        <div
                            className={classNames(styles['ruler-tick'], major && styles['ruler-tick-major'])}
                            style={{ top: `${(1 - height / top) * 100}%` }}
                        />
                        {major && (
                            <div className={styles['ruler-label']} style={{ top: `${(1 - height / top) * 100}%` }}>
                                {Number(height.toFixed(1))}
                            </div>
                        )}
                    </React.Fragment>
                ))}
                {suggestions.filter((suggestion) => !taken.has(suggestion.height)).map((suggestion) => (
                    <Marker
                        key={`suggestion-${suggestion.height}`}
                        suggestion
                        height={suggestion.height}
                        top={top}
                        label={i18n._('key-Printing/StopPoints-Suggestion at {{height}} mm', { height: suggestion.height.toFixed(2) })}
                        onClick={() => dispatch(stopPointActions.addStopPoint(suggestion.height, true))}
                    />
                ))}
                {stopPoints.filter((stopPoint) => stopPoint.id !== editingId).map((stopPoint) => (
                    <Marker
                        key={stopPoint.id}
                        height={stopPoint.height}
                        top={top}
                        label={i18n._('key-Printing/StopPoints-Stop point at {{height}} mm', { height: stopPoint.height.toFixed(2) })}
                        onClick={() => {
                            dispatch(stopPointActions.editStopPoint(stopPoint.id));
                            dispatch(printingActions.showGcodeLayers([layerRangeDisplayed[0], previewLayerAt(layers, stopPoint.height)]));
                        }}
                    />
                ))}
                <div
                    className={classNames(styles['ruler-pointer'], editing && styles['ruler-pointer-editing'])}
                    style={{ top: `${(1 - pointerHeight / top) * 100}%` }}
                    onPointerDown={onPointerDown}
                    onKeyDown={onKeyDown}
                    role="slider"
                    aria-valuemin={0}
                    aria-valuemax={top}
                    aria-valuenow={pointerHeight}
                    aria-valuetext={`${pointerHeight.toFixed(2)} mm, ${i18n._('key-Printing/StopPoints-Layer {{layer}}', { layer: layerOfHeight(layers, pointerHeight) })}`}
                    tabIndex={0}
                >
                    <div className={styles['ruler-pointer-value']}>{pointerHeight.toFixed(2)}</div>
                    <div className={styles['ruler-pointer-tip']} />
                </div>
            </div>
        </div>
    );
};

export default StopPointRuler;
