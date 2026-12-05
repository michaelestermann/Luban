import path from 'path';
import { test } from 'tape';
import i18n from '../src/app/lib/i18n';

// init the i18next instance the app module resolves (src/node_modules once installed for packaging, else the root one)
// eslint-disable-next-line import/no-dynamic-require
const i18next = require(require.resolve('i18next', { paths: [path.join(__dirname, '../src/app/lib')] }));

test('i18n._ with a count option uses the plain key when there is no plural entry', async (t) => {
    await i18next.init({
        lng: 'en',
        fallbackLng: 'en',
        resources: {
            en: {
                resource: {
                    'key-Test-{{count}} objects': '{{count}} objects',
                    'key-Test-{{count}} files': '{{count}} file',
                    'key-Test-{{count}} files_plural': '{{count}} files',
                },
            },
        },
        ns: ['resource'],
        defaultNS: 'resource',
        keySeparator: false,
        nsSeparator: false,
        pluralSeparator: '_',
        contextSeparator: '_',
        interpolation: { escapeValue: false },
    });

    t.equal(i18n._('key-Test-{{count}} objects', { count: 3 }), '3 objects', 'no plural entry: plain key, interpolated');
    t.equal(i18n._('key-Test-{{count}} files', { count: 3 }), '3 files', 'plural entry is still used when present');
    t.end();
});
