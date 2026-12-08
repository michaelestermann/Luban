import { StopPointLayers } from '../../../flux/printing/actions-stop-points';

const EPSILON = 1e-3;

// the number of layers printed when the print pauses at this height
export function layerOfHeight(layers: StopPointLayers, height: number): number {
    return layers ? layers.heights.filter((z) => z <= height + EPSILON).length : 0;
}

// the preview's number of the last layer printed below this height
export function previewLayerAt(layers: StopPointLayers, height: number): number {
    const count = layerOfHeight(layers, height);
    return layers.numbers[Math.max(0, count - 1)];
}

// the height of the top layer the preview shows
export function currentLayerHeight(layers: StopPointLayers, layerRangeDisplayed: number[]): number {
    if (!layers?.heights.length) {
        return 0;
    }
    const index = layers.numbers.indexOf(Math.round(layerRangeDisplayed[1]));
    return index < 0 ? layers.heights[layers.heights.length - 1] : layers.heights[index];
}

// the height of the layer above (1) or below (-1) this one
export function stepLayer(layers: StopPointLayers, height: number, direction: 1 | -1): number {
    const { heights } = layers;
    const index = heights.findIndex((z) => Math.abs(z - height) < EPSILON);
    if (index < 0) {
        return height;
    }
    return heights[Math.min(heights.length - 1, Math.max(0, index + direction))];
}
