import classNames from 'classnames';
import React, { useEffect, useState } from 'react';
import { shallowEqual, useDispatch, useSelector } from 'react-redux';

import { actions as printingActions } from '../../../flux/printing';
import stopPointActions, { StopPoint, StopPointLayers } from '../../../flux/printing/actions-stop-points';
import i18n from '../../../lib/i18n';
import { StopPointSuggestion } from '../../../lib/stop-point-suggestions';
import { currentLayerHeight, layerOfHeight, previewLayerAt, stepLayer } from './layers';
import styles from './styles.styl';
import type { RootState } from '../../../flux/index.def';

const HeightTitle: React.FC<{ height: number, layers: StopPointLayers, fromSuggestion?: boolean }> = ({ height, layers, fromSuggestion }) => (
    <div className={styles['card-title']}>
        {`${height.toFixed(2)} mm`}
        <span className={styles['card-layer']}>
            {` · ${i18n._('key-Printing/StopPoints-Layer {{layer}}', { layer: layerOfHeight(layers, height) })}`}
        </span>
        {fromSuggestion && <span className={styles['from-suggestion']}>{i18n._('key-Printing/StopPoints-From suggestion')}</span>}
    </div>
);

const RemoveButton: React.FC<{ index: number, onClick: () => void }> = ({ index, onClick }) => (
    <button
        type="button"
        className={styles['remove-button']}
        aria-label={i18n._('key-Printing/StopPoints-Remove stop point {{index}}', { index })}
        onClick={(event) => {
            event.stopPropagation();
            onClick();
        }}
    >
        ×
    </button>
);

const EditingStopPoint: React.FC<{ stopPoint: StopPoint, index: number, layers: StopPointLayers }> = ({ stopPoint, index, layers }) => {
    const dispatch = useDispatch();
    const [heightText, setHeightText] = useState(stopPoint.height.toFixed(2));
    useEffect(() => setHeightText(stopPoint.height.toFixed(2)), [stopPoint.height]);

    const setHeight = (height: number) => {
        if (Number.isFinite(height)) {
            dispatch(stopPointActions.updateStopPoint(stopPoint.id, { height }));
            dispatch(printingActions.showGcodeLayers([0, previewLayerAt(layers, height)]));
        }
        setHeightText(stopPoint.height.toFixed(2));
    };

    return (
        <div className={classNames(styles.card, styles['card-editing'])}>
            <div className={styles['card-row']}>
                <span className={classNames(styles.badge, styles['badge-editing'])}>{index}</span>
                <div className={styles['card-text']}>
                    <HeightTitle height={stopPoint.height} layers={layers} fromSuggestion={stopPoint.fromSuggestion} />
                </div>
                <RemoveButton index={index} onClick={() => dispatch(stopPointActions.removeStopPoint(stopPoint.id))} />
            </div>
            <div className={styles['field-row']}>
                <label htmlFor={`stop-point-height-${stopPoint.id}`} className={styles['field-label']}>
                    {i18n._('key-Printing/StopPoints-Height')}
                </label>
                <button
                    type="button"
                    className={styles['step-button']}
                    aria-label={i18n._('key-Printing/StopPoints-One layer lower')}
                    onClick={() => setHeight(stepLayer(layers, stopPoint.height, -1))}
                >
                    −
                </button>
                <div className={styles['height-input']}>
                    <input
                        id={`stop-point-height-${stopPoint.id}`}
                        value={heightText}
                        inputMode="decimal"
                        onChange={(event) => setHeightText(event.target.value)}
                        onBlur={() => setHeight(parseFloat(heightText.replace(',', '.')))}
                        onKeyDown={(event) => {
                            if (event.key === 'Enter') {
                                setHeight(parseFloat(heightText.replace(',', '.')));
                            }
                        }}
                    />
                    <span>mm</span>
                </div>
                <button
                    type="button"
                    className={styles['step-button']}
                    aria-label={i18n._('key-Printing/StopPoints-One layer higher')}
                    onClick={() => setHeight(stepLayer(layers, stopPoint.height, 1))}
                >
                    +
                </button>
            </div>
            <div className={styles['field-row']}>
                <label htmlFor={`stop-point-note-${stopPoint.id}`} className={styles['field-label']}>
                    {i18n._('key-Printing/StopPoints-Note')}
                </label>
                <input
                    id={`stop-point-note-${stopPoint.id}`}
                    className={styles['note-input']}
                    value={stopPoint.note}
                    placeholder={i18n._('key-Printing/StopPoints-e.g. Insert the magnets')}
                    onChange={(event) => dispatch(stopPointActions.updateStopPoint(stopPoint.id, { note: event.target.value }))}
                />
            </div>
        </div>
    );
};

function suggestionText(suggestion: StopPointSuggestion) {
    if (!suggestion.closed) {
        return i18n._('key-Printing/StopPoints-Probably a bridge (a hole across a wall)');
    }
    const size = `${suggestion.width.toFixed(1)} × ${suggestion.depth.toFixed(1)} mm`;
    return suggestion.count > 1
        ? i18n._('key-Printing/StopPoints-{{count}} closed cavities, {{size}}', { count: suggestion.count, size })
        : i18n._('key-Printing/StopPoints-Closed cavity, {{size}}', { size });
}

/**
 * The stop points of the print: where it pauses (M600), to put magnets, nuts or a new filament in.
 */
const StopPointsPanel: React.FC<{ className?: string }> = ({ className }) => {
    const dispatch = useDispatch();
    const layers = useSelector((state: RootState) => state.printing.stopPointLayers, shallowEqual) as StopPointLayers;
    const stopPoints = useSelector((state: RootState) => state.printing.stopPoints, shallowEqual) as StopPoint[];
    const suggestions = useSelector((state: RootState) => state.printing.stopPointSuggestions, shallowEqual) as StopPointSuggestion[];
    const editingId = useSelector((state: RootState) => state.printing.editingStopPointId) as string;
    const layerRangeDisplayed = useSelector((state: RootState) => state.printing.layerRangeDisplayed, shallowEqual) as number[];

    const currentHeight = currentLayerHeight(layers, layerRangeDisplayed);
    const taken = new Set(stopPoints.map((stopPoint) => stopPoint.height));
    const openSuggestions = suggestions.filter((suggestion) => !taken.has(suggestion.height));

    return (
        <div className={classNames(className, styles.panel)}>
            <div className={styles['panel-header']}>
                <span className={styles['panel-title']}>{i18n._('key-Printing/StopPoints-Stop Points')}</span>
                {layers && (
                    <span className={styles['panel-count']}>
                        {i18n._('key-Printing/StopPoints-{{count}} of {{total}} layers', { count: stopPoints.length, total: layers.heights.length })}
                    </span>
                )}
            </div>
            {!layers && <div className={styles['panel-hint']}>{i18n._('key-Printing/StopPoints-Reading the layers…')}</div>}
            {layers && stopPoints.map((stopPoint, i) => (stopPoint.id === editingId ? (
                <EditingStopPoint key={stopPoint.id} stopPoint={stopPoint} index={i + 1} layers={layers} />
            ) : (
                <div
                    key={stopPoint.id}
                    role="button"
                    tabIndex={0}
                    className={classNames(styles.card, styles['card-row'], styles['card-clickable'])}
                    onClick={() => {
                        dispatch(stopPointActions.editStopPoint(stopPoint.id));
                        dispatch(printingActions.showGcodeLayers([0, previewLayerAt(layers, stopPoint.height)]));
                    }}
                    onKeyDown={(event) => {
                        if (event.key === 'Enter' || event.key === ' ') {
                            event.preventDefault();
                            dispatch(stopPointActions.editStopPoint(stopPoint.id));
                        }
                    }}
                >
                    <span className={styles.badge}>{i + 1}</span>
                    <div className={styles['card-text']}>
                        <HeightTitle height={stopPoint.height} layers={layers} fromSuggestion={stopPoint.fromSuggestion} />
                        {stopPoint.note && <div className={styles['card-note']}>{stopPoint.note}</div>}
                    </div>
                    <RemoveButton index={i + 1} onClick={() => dispatch(stopPointActions.removeStopPoint(stopPoint.id))} />
                </div>
            )))}
            {layers && !editingId && (
                <button
                    type="button"
                    className={styles['add-button']}
                    onClick={() => dispatch(stopPointActions.addStopPoint(currentHeight))}
                >
                    {i18n._('key-Printing/StopPoints-+ Stop point at the current layer · {{height}} mm', { height: currentHeight.toFixed(2) })}
                </button>
            )}
            {layers && editingId && (
                <button type="button" className={styles['done-button']} onClick={() => dispatch(stopPointActions.editStopPoint(null))}>
                    {i18n._('key-Printing/StopPoints-Done')}
                </button>
            )}
            {openSuggestions.length > 0 && (
                <div className={styles.suggestions}>
                    <div className={styles['panel-header']}>
                        <span className={styles['suggestions-title']}>{i18n._('key-Printing/StopPoints-Suggestions from the model')}</span>
                        <span className={styles['panel-count']}>{i18n._('key-Printing/StopPoints-Cavities in the part')}</span>
                    </div>
                    {openSuggestions.map((suggestion) => (
                        <div key={suggestion.height} className={styles.suggestion}>
                            <div className={styles['card-text']}>
                                <HeightTitle height={suggestion.height} layers={layers} />
                                <div className={styles['card-note']}>{suggestionText(suggestion)}</div>
                            </div>
                            <button
                                type="button"
                                className={classNames(styles['apply-button'], suggestion.closed && styles['apply-button-strong'])}
                                onClick={() => dispatch(stopPointActions.addStopPoint(suggestion.height, true))}
                            >
                                {i18n._('key-Printing/StopPoints-Apply')}
                            </button>
                        </div>
                    ))}
                </div>
            )}
        </div>
    );
};

export default StopPointsPanel;
