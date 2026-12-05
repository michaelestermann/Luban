import path from 'path';
import test from 'tape';
import { SnapmakerA350Machine, SnapmakerArtisanMachine } from '../src/app/machines';
import { machineMismatch, plannedJob, startSummary } from '../src/app/lib/agent/job-summary';

// the i18next instance the app module resolves, with the real English and German texts
// eslint-disable-next-line import/no-dynamic-require
const i18next = require(require.resolve('i18next', { paths: [path.join(__dirname, '../src/app/lib')] }));
const resources = (lng) => ({ resource: require(`../src/app/resources/i18n/${lng}/resource.json`) }); // eslint-disable-line

test('agent job summary: setup', async (t) => {
    await i18next.init({
        lng: 'en',
        fallbackLng: 'en',
        resources: { en: resources('en'), de: resources('de') },
        ns: ['resource'],
        defaultNS: 'resource',
        keySeparator: false,
        nsSeparator: false,
        interpolation: { escapeValue: false }
    });
    t.end();
});

const notConnected = (machine) => ({
    workspace: { isConnected: false },
    machine: { activeMachine: machine, toolHead: { laserToolhead: '40W Laser Module', printingToolhead: 'dualExtruderToolheadForArtisan' } },
    laser: { gcodeFile: { name: 'star.nc', estimatedTime: 130 } },
    printing: { gcodeFile: { name: 'cube.gcode' }, printTime: 1301 }
});

test('agent job summary: a batch that connects and loads names the machine, file and time ahead', (t) => {
    const before = [{ id: 'machine.connect', params: { address: '127.0.0.1' } }, { id: 'machine.job.load', params: { from: 'laser' } }];
    const summary = startSummary(notConnected(SnapmakerArtisanMachine), {}, before);
    t.ok(summary.includes('"star.nc"'), summary);
    t.ok(summary.includes('127.0.0.1'), summary);
    t.ok(summary.includes('40W Laser Module'), summary);
    t.ok(summary.includes('About 2 min'), summary);
    t.ok(summary.includes('work origin and focus set on the machine'), summary);
    t.end();
});

test('agent job summary: a print load takes the slice time, a Snapmaker 2.0 laser names its focus', (t) => {
    const print = startSummary(notConnected(SnapmakerArtisanMachine), {}, [{ id: 'machine.job.load', params: { from: 'printing' } }]);
    t.ok(print.includes('"cube.gcode"') && print.includes('About 22 min'), print);
    const sm2 = startSummary(notConnected(SnapmakerA350Machine), { laserFocus: 'material_thickness', materialThicknessMm: 3 },
        [{ id: 'machine.job.load', params: { from: 'laser' } }]);
    t.ok(sm2.includes('material 3 mm thick'), sm2);
    t.end();
});

test('agent job summary: without a batch it describes the loaded workspace job', (t) => {
    const state = {
        workspace: { isConnected: true, server: { name: 'Snapy' }, headType: 'printing', toolHead: 'single', gcodeFile: { name: 'a.gcode', estimated_time: '600' } },
        machine: {}
    };
    t.equal(startSummary(state, {}), 'Start "a.gcode" on Snapy (single).\nAbout 10 min.', 'one detail per line');
    t.end();
});

test('agent job summary: it is shown in the language of Luban', async (t) => {
    const state = {
        workspace: { isConnected: true, server: { name: 'Snapy' }, headType: 'laser', toolHead: '40W Laser Module', gcodeFile: { name: 'a.nc', estimated_time: 600 } },
        machine: {}
    };
    await i18next.changeLanguage('de');
    const summary = startSummary(state, {});
    await i18next.changeLanguage('en');
    t.equal(summary, '„a.nc“ auf Snapy (40W Laser Module) starten.\nEtwa 10 Min.\n'
        + 'Der Laser verwendet den an der Maschine eingestellten Arbeitsursprung und Fokus.');
    t.end();
});

test('agent job summary: a load of a mode without G-code plans no file (the start is refused before asking)', (t) => {
    const state = notConnected(SnapmakerArtisanMachine);
    state.laser.gcodeFile = null;
    const job = plannedJob(state, [{ id: 'machine.job.load', params: { from: 'laser' } }]);
    t.equal(job.head, 'laser');
    t.equal(job.fileName, null);
    t.end();
});

test('agent job summary: the approval says when the machine homes first', (t) => {
    const unhomed = {
        workspace: { isConnected: true, isHomed: false, server: { name: 'Snapy' }, headType: 'laser', toolHead: '40W', gcodeFile: { name: 's.nc' } },
        machine: {}
    };
    t.ok(startSummary(unhomed, {}).includes('It homes first'), 'connected and not homed');
    const before = [{ id: 'machine.connect', params: { address: '1.2.3.4' } }, { id: 'machine.job.load', params: { from: 'laser' } }];
    t.ok(startSummary(notConnected(SnapmakerArtisanMachine), {}, before).includes('homes first if it was just switched on'), 'connects in the batch');
    t.end();
});

test('agent job summary: a connected machine or head other than the configured one is a mismatch', (t) => {
    const state = (machineIdentifier, toolHead, connectionType = 'wifi') => ({
        workspace: { isConnected: true, connectionType, headType: 'laser', machineIdentifier, toolHead },
        machine: { series: 'A400', toolHead: { laserToolhead: '40W Laser Module' } }
    });
    t.equal(machineMismatch(state('A400', '40W Laser Module')), null);
    t.deepEqual(machineMismatch(state('A400', '20W Laser Module')), {
        configured: { machine: 'A400', toolHead: '40W Laser Module' },
        connected: { machine: 'A400', toolHead: '20W Laser Module' }
    });
    t.ok(machineMismatch(state('A350', '40W Laser Module')));
    t.equal(machineMismatch(state('A400', '20W Laser Module', 'serial')), null, 'Luban does not check serial connections');
    t.equal(machineMismatch({ workspace: { isConnected: false }, machine: {} }), null);
    t.end();
});
