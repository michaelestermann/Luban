import test from 'tape';
import { CommandRegistry, validateParams } from '../src/app/lib/agent/registry';

const make = () => {
    const registry = new CommandRegistry();
    registry.register({
        id: 'printing.material.set',
        label: 'Set print material',
        doc: 'Choose the filament definition',
        cls: 'edit',
        params: { type: 'object', required: ['id'], properties: { id: { type: 'string' }, extruder: { type: 'string', enum: ['left', 'right'] } } },
        handler: async (params) => ({ set: params.id })
    });
    registry.register({
        id: 'app.status',
        label: 'Status',
        doc: 'Mode, machine and selection',
        cls: 'read',
        params: { type: 'object', properties: {} },
        handler: async () => ({ ok: true })
    });
    return registry;
};

test('agent registry: find ranks id and label matches', (t) => {
    const found = make().find('material', 5);
    t.equal(found[0].id, 'printing.material.set');
    t.equal(found[0].cls, 'edit');
    t.equal(found.length, 1);
    t.end();
});

test('agent registry: call runs the handler with valid params', async (t) => {
    t.deepEqual(await make().call('printing.material.set', { id: 'material.pla' }), { set: 'material.pla' });
    t.end();
});

test('agent registry: unknown id and bad params are rejected', async (t) => {
    const registry = make();
    try {
        await registry.call('nope', {});
        t.fail('no error');
    } catch (e) {
        t.ok(/Unknown command "nope"/.test(e.message), e.message);
    }
    try {
        await registry.call('printing.material.set', { id: 3 });
        t.fail('no error');
    } catch (e) {
        t.ok(/params.id: expected string/.test(e.message), e.message);
    }
    t.end();
});

test('agent registry: validateParams', (t) => {
    const schema = { type: 'object', required: ['n'], properties: { n: { type: 'number', minimum: 1, maximum: 5 }, m: { type: 'string', enum: ['a'] } } };
    t.equal(validateParams(schema, { n: 2 }), null);
    t.equal(validateParams(schema, {}), 'params.n: required');
    t.equal(validateParams(schema, { n: 9 }), 'params.n: must be at most 5');
    t.equal(validateParams(schema, { n: 2, m: 'b' }), 'params.m: must be one of a');
    t.equal(validateParams(schema, { n: 2, x: 1 }), 'params.x: unknown parameter');
    t.end();
});
