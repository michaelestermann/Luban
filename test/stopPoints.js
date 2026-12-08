import fs from 'fs';
import os from 'os';
import path from 'path';
import test from 'tape';
import { applyStopPoints } from '../src/server/lib/stop-points';

const GCODE = [
    ';FLAVOR:Marlin',
    ';LAYER:-1',
    'G0 F600 X1 Y1 Z0.3',
    'G1 X2 E1',
    ';LAYER:0',
    'G0 X1 Y1 Z0.5',
    'G1 X2 E2',
    ';LAYER:1',
    'G0 X1 Y1 Z0.7',
    'G1 X2 E3',
    ';LAYER:2',
    'G1 F1500 E2',
    'G0 X1 Y1 Z0.9',
    'G1 X2 E4',
    ';End of Gcode',
].join('\n');

function gcodeFile() {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'stop-points-'));
    const file = path.join(dir, 'model.gcode');
    fs.writeFileSync(file, `${GCODE}\n`);
    return file;
}

test('stop points: an M600 with the note before the first layer above each stop', async (t) => {
    const file = gcodeFile();
    const result = await applyStopPoints(file, [{ height: 0.5, note: 'Magnets\nin' }, { height: 5 }]);
    t.deepEqual(result.layerHeights, [0.3, 0.5, 0.7, 0.9], 'the height of every layer, raft layer included');
    t.deepEqual(result.layerNumbers, [-1, 0, 1, 2]);
    t.deepEqual(result.stopLayers, [2, -1], 'the pause comes before layer 1, a stop above the print is skipped');
    const lines = fs.readFileSync(file, 'utf8').split('\n');
    const at = lines.indexOf(';LAYER:1');
    t.deepEqual(lines.slice(at, at + 4), [';LAYER:1', ';STOP_POINT:0.50 Magnets in', 'M600', 'G0 X1 Y1 Z0.7']);
    t.equal(lines.filter((line) => line === 'M600').length, 1);
    t.equal(result.size, fs.statSync(file).size);
    t.end();
});

test('stop points: changing and removing them starts again from the sliced file', async (t) => {
    const file = gcodeFile();
    await applyStopPoints(file, [{ height: 0.3 }]);
    await applyStopPoints(file, [{ height: 0.7 }]);
    const lines = fs.readFileSync(file, 'utf8').split('\n');
    t.equal(lines.filter((line) => line === 'M600').length, 1, 'only the current stop point is in the file');
    t.equal(lines[lines.indexOf(';LAYER:2') + 2], 'M600');
    await applyStopPoints(file, []);
    t.equal(fs.readFileSync(file, 'utf8'), `${GCODE}\n`, 'without stop points the file is the sliced one again');
    t.end();
});
