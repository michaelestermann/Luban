import test from 'tape';
import { APPROVAL_TTL_MS, createApprovals } from '../src/app/lib/agent/approvals';

const setup = () => {
    let t = 1000;
    let n = 0;
    const approvals = createApprovals(() => t, () => `tok${++n}`);
    return { approvals, advance: (ms) => { t += ms; } };
};

test('agent approvals: a granted approval is used once for its exact call', (t) => {
    const { approvals } = setup();
    const { token, summary } = approvals.request('machine.job.start', { a: 1 }, 'Start the job');
    t.equal(summary, 'Start the job');
    t.equal(approvals.consume(token, 'machine.job.start', { a: 1 }), false, 'not granted yet');
    t.equal(approvals.grant(token), true);
    t.equal(approvals.consume(token, 'machine.job.start', { a: 2 }), false, 'other params');
    t.equal(approvals.consume(token, 'machine.connect', { a: 1 }), false, 'other command');
    t.equal(approvals.consume(token, 'machine.job.start', { a: 1 }), true);
    t.equal(approvals.consume(token, 'machine.job.start', { a: 1 }), false, 'used up');
    t.end();
});

test('agent approvals: declined and expired approvals do not work', (t) => {
    const { approvals, advance } = setup();
    const a = approvals.request('machine.job.start', {}, 's');
    approvals.decline(a.token);
    t.equal(approvals.grant(a.token), false);

    const b = approvals.request('machine.job.start', {}, 's');
    approvals.grant(b.token);
    advance(APPROVAL_TTL_MS + 1);
    t.equal(approvals.consume(b.token, 'machine.job.start', {}), false);
    t.equal(approvals.consume(undefined, 'machine.job.start', {}), false);
    t.end();
});
