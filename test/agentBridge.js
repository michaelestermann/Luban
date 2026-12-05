import test from 'tape';
import { createRelay } from '../src/server/services/agent/relay';

const fakeHost = (id = 'h1') => {
    const sent = [];
    return { id, sent, emit: (event, payload) => sent.push({ event, payload }) };
};

test('agent relay: rejects without a host', async (t) => {
    const relay = createRelay();
    try {
        await relay.call('app.status', {});
        t.fail('no error');
    } catch (e) {
        t.ok(/Luban is still starting/.test(e.message), e.message);
    }
    t.end();
});

test('agent relay: pairs a result with its call', async (t) => {
    const relay = createRelay();
    const host = fakeHost();
    relay.setHost(host);
    const p = relay.call('app.status', { a: 1 });
    t.equal(host.sent[0].event, 'agent:call');
    const { id, method, params } = host.sent[0].payload;
    t.equal(method, 'app.status');
    t.deepEqual(params, { a: 1 });
    relay.result({ id, result: { mode: 'printing' } });
    t.deepEqual(await p, { mode: 'printing' });
    t.end();
});

test('agent relay: an error result rejects the call', async (t) => {
    const relay = createRelay();
    const host = fakeHost();
    relay.setHost(host);
    const p = relay.call('x', {});
    relay.result({ id: host.sent[0].payload.id, error: 'boom' });
    try {
        await p;
        t.fail('no error');
    } catch (e) {
        t.equal(e.message, 'boom');
    }
    t.end();
});

test('agent relay: pending calls fail when the host goes away', async (t) => {
    const relay = createRelay();
    const host = fakeHost('h1');
    relay.setHost(host);
    const p = relay.call('printing.slice', {});
    relay.hostGone('other');
    t.ok(relay.hasHost(), 'another socket leaving keeps the host');
    relay.hostGone('h1');
    t.notOk(relay.hasHost());
    try {
        await p;
        t.fail('no error');
    } catch (e) {
        t.ok(/reloaded or closed/.test(e.message), e.message);
    }
    t.end();
});

test('agent relay: a call times out', async (t) => {
    const relay = createRelay();
    relay.setHost(fakeHost());
    try {
        await relay.call('printing.slice', {}, 20);
        t.fail('no error');
    } catch (e) {
        t.ok(/did not finish within/.test(e.message), e.message);
    }
    t.end();
});
