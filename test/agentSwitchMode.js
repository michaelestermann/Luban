import test from 'tape';
import { projectToActivate } from '../src/app/lib/agent/project-choice';

const tabs = (activeDocByHead = {}) => ({
    order: ['p1', 'l1', 'l2', 'c1'],
    activeDocByHead,
    documents: {
        p1: { id: 'p1', headType: 'printing', lastActiveAt: 5 },
        l1: { id: 'l1', headType: 'laser', lastActiveAt: 9 },
        l2: { id: 'l2', headType: 'laser', lastActiveAt: 3 },
        c1: { id: 'c1', headType: 'cnc', lastActiveAt: 1 }
    }
});

test('agent switch mode: a mode with its live project needs no tab switch', (t) => {
    t.equal(projectToActivate(tabs({ laser: 'l2' }), 'laser'), null);
    t.end();
});

test('agent switch mode: without a live project the last used project of the mode is opened', (t) => {
    t.equal(projectToActivate(tabs(), 'laser'), 'l1');
    t.equal(projectToActivate(tabs({ laser: 'gone' }), 'laser'), 'l1');
    t.equal(projectToActivate(tabs(), 'cnc'), 'c1');
    t.end();
});

test('agent switch mode: workspace, or a mode without projects, opens the page as it is', (t) => {
    t.equal(projectToActivate(tabs(), 'workspace'), null);
    t.equal(projectToActivate({ ...tabs(), order: ['p1'] }, 'laser'), null);
    t.equal(projectToActivate(undefined, 'laser'), null);
    t.end();
});
