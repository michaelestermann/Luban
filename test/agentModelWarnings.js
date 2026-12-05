import test from 'tape';
import { modelWarnings } from '../src/app/lib/agent/model-warnings';

test('agent model warnings: a sound model inside the volume has none', (t) => {
    t.deepEqual(modelWarnings({ needRepair: false, overstepped: false }), []);
    t.end();
});

test('agent model warnings: a damaged model outside the volume names both and the repair command', (t) => {
    const warnings = modelWarnings({ needRepair: true, overstepped: true });
    t.equal(warnings.length, 2);
    t.ok(warnings[0].includes('printing.models.repair'));
    t.ok(warnings[1].includes('build volume'));
    t.end();
});
