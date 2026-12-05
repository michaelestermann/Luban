import test from 'tape';
import path from 'path';
import { createServer, toContent, withFileData } from '../src/agent-mcp/luban-mcp';

const fakeLuban = (handlers = {}) => {
    const calls = [];
    return {
        calls,
        call: async (method, params) => {
            calls.push({ method, params });
            if (handlers[method]) {
                return handlers[method](params);
            }
            return { result: { ok: true }, context: { mode: 'printing' } };
        }
    };
};

test('luban-mcp: initialize answers with the protocol and tools capability', async (t) => {
    const server = createServer({ luban: fakeLuban(), guideText: () => 'guide' });
    const r = await server.handle({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18' } });
    t.equal(r.result.protocolVersion, '2025-06-18');
    t.deepEqual(r.result.capabilities, { tools: {} });
    t.equal(r.result.serverInfo.name, 'luban');
    const old = await server.handle({ jsonrpc: '2.0', id: 2, method: 'initialize', params: { protocolVersion: '1999-01-01' } });
    t.equal(old.result.protocolVersion, '2025-06-18');
    t.end();
});

test('luban-mcp: tools/list and unknown methods', async (t) => {
    const server = createServer({ luban: fakeLuban(), guideText: () => 'guide' });
    const list = await server.handle({ jsonrpc: '2.0', id: 1, method: 'tools/list' });
    const names = list.result.tools.map(tool => tool.name);
    ['guide', 'status', 'find_commands', 'call_command', 'batch', 'list_materials', 'print_model', 'preview'].forEach(name => t.ok(names.includes(name), name));
    const unknown = await server.handle({ jsonrpc: '2.0', id: 2, method: 'nope' });
    t.equal(unknown.error.code, -32601);
    t.equal(await server.handle({ jsonrpc: '2.0', method: 'notifications/initialized' }), null);
    t.end();
});

test('luban-mcp: a refused call is a tool error with Luban\'s message', async (t) => {
    const luban = fakeLuban({
        call: async () => { throw new Error('Luban AI access is off. Enable it in Luban → Preferences → AI.'); }
    });
    const server = createServer({ luban, guideText: () => '' });
    const r = await server.handle({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'call_command', arguments: { id: 'app.status' } } });
    t.equal(r.result.isError, true);
    t.ok(/access is off/.test(r.result.content[0].text));
    t.end();
});

test('luban-mcp: import paths become file data, other params pass through', (t) => {
    const cwd = path.resolve(__dirname);
    const params = withFileData(cwd, 'printing.model.import', { path: 'lubanMcp.js' });
    t.equal(params.name, 'lubanMcp.js');
    t.ok(params.dataBase64.length > 10);
    t.notOk(params.path);
    t.deepEqual(withFileData(cwd, 'printing.material.set', { path: 'x', id: 'a' }), { path: 'x', id: 'a' });
    t.throws(() => withFileData(cwd, 'printing.model.import', { path: 'missing.stl' }), /File not found/);
    t.end();
});

test('luban-mcp: image results become image content', (t) => {
    const content = toContent({ result: { image: 'data:image/png;base64,AAAA' }, context: { mode: 'printing' } });
    t.deepEqual(content[0], { type: 'image', data: 'AAAA', mimeType: 'image/png' });
    t.ok(/"mode": "printing"/.test(content[1].text));
    t.end();
});

test('luban-mcp: print_model imports, sets the material, arranges and slices in order', async (t) => {
    const luban = fakeLuban({
        call: async ({ id }) => {
            if (id === 'printing.slice') {
                return { result: { printTimeSeconds: 600 }, context: {} };
            }
            if (id === 'printing.models.list') {
                return { result: { models: [{ name: 'lubanMcp.js' }] }, context: {} };
            }
            return { result: {}, context: {} };
        }
    });
    const server = createServer({ luban, cwd: path.resolve(__dirname), guideText: () => '' });
    const r = await server.handle({
        jsonrpc: '2.0',
        id: 1,
        method: 'tools/call',
        params: { name: 'print_model', arguments: { files: ['lubanMcp.js'], material: 'material.pla' } }
    });
    t.notOk(r.result.isError, JSON.stringify(r.result));
    t.deepEqual(luban.calls.map(c => c.params.id), [
        'app.switch_mode', 'printing.model.import', 'printing.material.set', 'printing.arrange', 'printing.models.list', 'printing.slice'
    ]);
    t.ok(/"printTimeSeconds": 600/.test(r.result.content[0].text));
    t.end();
});
