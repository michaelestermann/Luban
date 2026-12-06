import test from 'tape';
import { checkSettingValue } from '../src/app/lib/agent/setting-value';
import { laserOverrides } from '../src/app/lib/agent/commands/laser-overrides';

test('agent setting value: type, options and limits are checked', (t) => {
    const infill = { type: 'float', minimum_value: '0', maximum_value: '100', default_value: 15 };
    t.deepEqual(checkSettingValue('infill_sparse_density', infill, 20), { value: 20 });
    t.ok(checkSettingValue('infill_sparse_density', infill, 120).error.includes('at most 100'));
    t.ok(checkSettingValue('infill_sparse_density', infill, 'lots').error.includes('number'));
    t.deepEqual(checkSettingValue('support_enable', { type: 'bool' }, true), { value: true });
    t.ok(checkSettingValue('support_enable', { type: 'bool' }, 'yes').error);
    const adhesion = { type: 'enum', options: { skirt: 'Skirt', brim: 'Brim' } };
    t.deepEqual(checkSettingValue('adhesion_type', adhesion, 'brim'), { value: 'brim' });
    t.ok(checkSettingValue('adhesion_type', adhesion, 'glue').error.includes('skirt, brim'));
    t.ok(checkSettingValue('wall_line_count', { type: 'int' }, 2.5).error.includes('whole'));
    t.ok(checkSettingValue('nope', undefined, 1).error.includes('no such setting'));
    t.end();
});

test('agent laser overrides: only the given changes, in Luban\'s G-code config keys', (t) => {
    t.deepEqual(laserOverrides({}), {});
    t.deepEqual(laserOverrides({ speedMmPerMin: 300, powerPercent: 80, passes: 2, passDepthMm: 0.5 }), {
        workSpeed: 300, fixedPower: 80, fixedPowerEnabled: true, multiPasses: 2, multiPassEnabled: true, multiPassDepth: 0.5
    });
    t.deepEqual(laserOverrides({ pathType: 'fill', fillIntervalMm: 0.2, passes: 1 }), {
        pathType: 'fill', fillInterval: 0.2, multiPasses: 1, multiPassEnabled: false
    });
    t.end();
});
