import fs from 'fs-extra';
import readline from 'readline';

export interface StopPoint {
    height: number;
    note?: string;
}

export interface StopPointsResult {
    // the height every layer is printed up to, in file order (raft layers included)
    layerHeights: number[];
    // the slicer's number of every layer, as in its ;LAYER: comment (raft layers below 0)
    layerNumbers: number[];
    // index into layerHeights of the layer each stop point pauses before, -1 if it is above the print
    stopLayers: number[];
    size: number;
}

const LAYER_PREFIX = ';LAYER:';
const Z_PATTERN = /^G[01]\s.*Z(-?[\d.]+)/;
const EPSILON = 1e-3;

function pauseBefore(layerHeights: number[], height: number): number {
    return layerHeights.findIndex((z) => z > height + EPSILON);
}

async function readLayers(file: string): Promise<{ heights: number[], numbers: number[] }> {
    const heights: number[] = [];
    const numbers: number[] = [];
    let waitingForZ = false;
    const lines = readline.createInterface({ input: fs.createReadStream(file), crlfDelay: Infinity });
    for await (const line of lines) {
        if (line.startsWith(LAYER_PREFIX)) {
            heights.push(heights.length ? heights[heights.length - 1] : 0);
            numbers.push(parseInt(line.slice(LAYER_PREFIX.length), 10));
            waitingForZ = true;
        } else if (waitingForZ) {
            const match = Z_PATTERN.exec(line);
            if (match) {
                heights[heights.length - 1] = parseFloat(match[1]);
                waitingForZ = false;
            }
        }
    }
    return { heights, numbers };
}

/**
 * Writes the stop points into a sliced G-code file: an M600 (pause the print job) before the first layer above each stop height.
 * The file as it came from the slicer is kept next to it, so the stop points can be changed and removed again.
 */
export async function applyStopPoints(gcodeFile: string, stopPoints: StopPoint[]): Promise<StopPointsResult> {
    const originalFile = `${gcodeFile}.original`;
    if (!await fs.pathExists(originalFile)) {
        await fs.copy(gcodeFile, originalFile);
    }

    const { heights: layerHeights, numbers: layerNumbers } = await readLayers(originalFile);
    const stopLayers = stopPoints.map((stopPoint) => pauseBefore(layerHeights, stopPoint.height));

    const pauses = new Map<number, string[]>();
    stopPoints.forEach((stopPoint, i) => {
        const layer = stopLayers[i];
        if (layer < 0) {
            return;
        }
        const note = (stopPoint.note || '').replace(/[\r\n]+/g, ' ').trim();
        const lines = pauses.get(layer) || [];
        lines.push(`;STOP_POINT:${stopPoint.height.toFixed(2)}${note ? ` ${note}` : ''}`);
        pauses.set(layer, lines);
    });

    const tmpFile = `${gcodeFile}.stop-points`;
    const output = fs.createWriteStream(tmpFile);
    const write = async (text: string): Promise<void> => {
        if (!output.write(text)) {
            await new Promise<void>((resolve) => output.once('drain', () => resolve()));
        }
    };
    let layer = -1;
    const lines = readline.createInterface({ input: fs.createReadStream(originalFile), crlfDelay: Infinity });
    for await (const line of lines) {
        await write(`${line}\n`);
        if (line.startsWith(LAYER_PREFIX)) {
            layer++;
            const pause = pauses.get(layer);
            if (pause) {
                await write(`${pause.join('\n')}\nM600\n`);
            }
        }
    }
    await new Promise((resolve, reject) => {
        output.end(resolve);
        output.on('error', reject);
    });
    await fs.move(tmpFile, gcodeFile, { overwrite: true });

    const { size } = await fs.stat(gcodeFile);
    return { layerHeights, layerNumbers, stopLayers, size };
}
