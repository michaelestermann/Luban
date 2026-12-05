import test from 'tape';
import { checkAccess, OFF_MESSAGE } from '../src/app/lib/agent/policy';

test('agent policy: off refuses everything', (t) => {
    ['read', 'edit', 'execute', 'halt'].forEach((cls) => {
        const r = checkAccess('off', cls, 'ask');
        t.equal(r.allowed, false, cls);
        t.equal(r.reason, OFF_MESSAGE);
    });
    t.end();
});

test('agent policy: edit allows read, edit and halt only', (t) => {
    t.equal(checkAccess('edit', 'read', 'ask').allowed, true);
    t.equal(checkAccess('edit', 'edit', 'ask').allowed, true);
    t.equal(checkAccess('edit', 'halt', 'ask').allowed, true);
    const ex = checkAccess('edit', 'execute', 'auto');
    t.equal(ex.allowed, false);
    t.ok(/Edit and execute/.test(ex.reason));
    t.end();
});

test('agent policy: execute asks only for execute commands in ask mode', (t) => {
    t.deepEqual(checkAccess('execute', 'execute', 'ask'), { allowed: true, needsApproval: true });
    t.deepEqual(checkAccess('execute', 'execute', 'auto'), { allowed: true, needsApproval: false });
    t.deepEqual(checkAccess('execute', 'halt', 'ask'), { allowed: true, needsApproval: false });
    t.deepEqual(checkAccess('execute', 'edit', 'ask'), { allowed: true, needsApproval: false });
    t.end();
});

test('agent policy: unknown level counts as off', (t) => {
    t.equal(checkAccess(undefined, 'read', 'ask').allowed, false);
    t.end();
});
