import test from 'tape';
import { applyToolDefinition } from '../src/app/toolpaths/apply-tool-definition';

const preset = (pathType) => ({
    definitionId: 'basswood.cutting_3mm',
    name: 'Cutting 3mm',
    settings: {
        path_type: { default_value: pathType },
        work_speed: { default_value: 300 },
        fixed_power: { default_value: 100 },
        multi_passes: { default_value: 2 }
    }
});

test('applyToolDefinition: a laser preset becomes the G-code config in camel case', (t) => {
    const out = applyToolDefinition('laser', { id: 'tp1', gcodeConfig: { jogSpeed: 3000 } }, preset('path'));
    t.equal(out.id, 'tp1');
    t.deepEqual(out.toolParams, { definitionId: 'basswood.cutting_3mm', definitionName: 'Cutting 3mm' });
    t.equal(out.gcodeConfig.jogSpeed, 3000, 'keeps other config');
    t.equal(out.gcodeConfig.workSpeed, 300);
    t.equal(out.gcodeConfig.fixedPower, 100);
    t.equal(out.gcodeConfig.multiPasses, 2);
    t.equal(out.gcodeConfig.multiPassEnabled, true);
    t.end();
});

test('applyToolDefinition: a fill preset runs one pass', (t) => {
    const out = applyToolDefinition('laser', { gcodeConfig: {} }, preset('fill'));
    t.equal(out.gcodeConfig.multiPassEnabled, false);
    t.equal(out.gcodeConfig.multiPasses, 1);
    t.end();
});

test('applyToolDefinition: without a preset only the params are reset', (t) => {
    const out = applyToolDefinition('laser', { gcodeConfig: { a: 1 }, toolParams: { x: 1 } }, null);
    t.deepEqual(out.gcodeConfig, { a: 1 });
    t.deepEqual(out.toolParams, {});
    t.end();
});
