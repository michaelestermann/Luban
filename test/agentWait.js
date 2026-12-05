import test from 'tape';
import { pollFor, waitFor } from '../src/app/lib/agent/wait';

const fakeStore = (state) => {
    let listeners = [];
    return {
        getState: () => state,
        subscribe: (fn) => {
            listeners.push(fn);
            return () => { listeners = listeners.filter(l => l !== fn); };
        },
        set: (next) => {
            state = next;
            listeners.forEach(l => l());
        },
        count: () => listeners.length
    };
};

test('agent waitFor: resolves at once when the state already matches', async (t) => {
    t.equal(await waitFor(fakeStore({ n: 2 }), s => (s.n > 1 ? s.n : undefined), 100, 'n'), 2);
    t.end();
});

test('agent waitFor: resolves on a later state and unsubscribes', async (t) => {
    const store = fakeStore({ n: 0 });
    const p = waitFor(store, s => (s.n > 1 ? 'done' : undefined), 1000, 'n');
    store.set({ n: 1 });
    store.set({ n: 2 });
    t.equal(await p, 'done');
    t.equal(store.count(), 0);
    t.end();
});

test('agent waitFor: rejects on timeout with what it waited for', async (t) => {
    const store = fakeStore({ n: 0 });
    try {
        await waitFor(store, () => undefined, 20, 'the slice');
        t.fail('no error');
    } catch (e) {
        t.ok(/waiting for the slice/.test(e.message), e.message);
        t.equal(store.count(), 0);
    }
    t.end();
});

test('agent pollFor: resolves when the probe answers and times out otherwise', async (t) => {
    let n = 0;
    t.equal(await pollFor(() => (++n >= 3 ? 'ok' : undefined), 1000, 'n', 5), 'ok');
    try {
        await pollFor(() => undefined, 30, 'the arrangement', 5);
        t.fail('no error');
    } catch (e) {
        t.ok(/waiting for the arrangement/.test(e.message), e.message);
    }
    t.end();
});
