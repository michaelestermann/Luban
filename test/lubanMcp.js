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

const approvingLuban = (dialogAnswer) => {
    const calls = [];
    return {
        calls,
        call: async (method, params) => {
            calls.push({ method, params });
            if (method === 'call' && !params.approvalToken) {
                return { result: { needsApproval: { token: 'tok', summary: 'Start "cube.gcode" on Artisan' } } };
            }
            if (method === 'approval.dialog') {
                return { result: { approved: dialogAnswer } };
            }
            return { result: { workflowStatus: 'running' }, context: {} };
        }
    };
};

const callTool = (server, name, args = {}) => server.handle({ jsonrpc: '2.0', id: 9, method: 'tools/call', params: { name, arguments: args } });

test('luban-mcp: an execute command is approved through MCP elicitation, then called with the token', async (t) => {
    const luban = approvingLuban();
    const asked = [];
    const server = createServer({
        luban,
        guideText: () => '',
        request: async (method, params) => {
            asked.push({ method, params });
            return { action: 'accept', content: { approve: true } };
        }
    });
    await server.handle({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: { elicitation: {} } } });
    const r = await callTool(server, 'call_command', { id: 'machine.job.resume' });
    t.notOk(r.result.isError, JSON.stringify(r.result));
    t.equal(asked[0].method, 'elicitation/create');
    t.ok(/cube.gcode/.test(asked[0].params.message));
    t.deepEqual(luban.calls.map(c => c.method), ['call', 'approval.grant', 'call']);
    t.equal(luban.calls[2].params.approvalToken, 'tok');
    t.end();
});

test('luban-mcp: a declined approval is a tool error and the command is not run', async (t) => {
    const luban = approvingLuban();
    const server = createServer({ luban, guideText: () => '', request: async () => ({ action: 'decline' }) });
    await server.handle({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { capabilities: { elicitation: {} } } });
    const r = await callTool(server, 'call_command', { id: 'machine.job.resume' });
    t.equal(r.result.isError, true);
    t.ok(/did not approve/.test(r.result.content[0].text));
    t.deepEqual(luban.calls.map(c => c.method), ['call', 'approval.decline']);
    t.end();
});

test('luban-mcp: without elicitation Luban asks in its own dialog', async (t) => {
    const luban = approvingLuban(true);
    const server = createServer({ luban, guideText: () => '' });
    await server.handle({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { capabilities: {} } });
    const r = await callTool(server, 'call_command', { id: 'machine.job.resume' });
    t.notOk(r.result.isError, JSON.stringify(r.result));
    t.deepEqual(luban.calls.map(c => c.method), ['call', 'approval.dialog', 'call']);
    t.end();
});

test('luban-mcp: start_job connects, loads and starts with the laser focus in one batch', async (t) => {
    const luban = fakeLuban({
        call: async () => ({ result: { connected: false }, context: {} }),
        batch: async ({ steps }) => ({ result: { completed: steps.map(step => ({ id: step.id, result: { started: step.id } })) }, context: {} })
    });
    const server = createServer({ luban, guideText: () => '' });
    const r = await callTool(server, 'start_job', { address: '10.0.0.5', from: 'laser', laser_focus: 'material_thickness', material_thickness_mm: 3 });
    t.notOk(r.result.isError);
    const { steps } = luban.calls.find(c => c.method === 'batch').params;
    t.deepEqual(steps, [
        { id: 'machine.connect', params: { address: '10.0.0.5' } },
        { id: 'machine.job.load', params: { from: 'laser' } },
        { id: 'machine.job.start', params: { laserFocus: 'material_thickness', materialThicknessMm: 3 } }
    ]);
    t.end();
});

test('luban-mcp: an approval left unanswered in Luban is reported as such, and nothing runs', async (t) => {
    const luban = fakeLuban({
        call: async () => ({ result: { needsApproval: { token: 't1', commandId: 'machine.job.resume', summary: 'Resume' } }, context: {} }),
        'approval.dialog': async () => ({ result: { approved: false, expired: true }, context: {} })
    });
    const server = createServer({ luban, guideText: () => '' });
    await server.handle({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { capabilities: {} } });
    const r = await callTool(server, 'call_command', { id: 'machine.job.resume' });
    t.equal(r.result.isError, true);
    t.ok(/did not answer the approval in Luban within 5 minutes/.test(r.result.content[0].text), r.result.content[0].text);
    t.deepEqual(luban.calls.map(c => c.method), ['call', 'approval.dialog']);
    t.end();
});

test('luban-mcp: cnc_job imports, creates the toolpath with method and depth, and generates in order', async (t) => {
    const luban = fakeLuban({
        call: async ({ id }) => {
            if (id === 'cnc.toolpath.create') {
                return { result: { tool: { id: 'tool.Basswood_FEM4' } }, context: {} };
            }
            if (id === 'cnc.models.list') {
                return { result: { models: [{ name: 'lubanMcp.js' }] }, context: {} };
            }
            return { result: { gcodeFile: 'a.nc', estimatedTimeSeconds: 60 }, context: {} };
        }
    });
    const server = createServer({ luban, cwd: path.resolve(__dirname), guideText: () => '' });
    const r = await callTool(server, 'cnc_job', { files: ['lubanMcp.js'], tool: 'tool.Basswood_FEM4', path_type: 'outline', depth_mm: 3, tabs: true });
    t.notOk(r.result.isError, JSON.stringify(r.result));
    const ids = luban.calls.map(c => c.params.id);
    t.deepEqual(ids, ['app.switch_mode', 'cnc.image.import', 'cnc.toolpath.create', 'cnc.models.list', 'cnc.gcode.generate']);
    t.deepEqual(luban.calls[2].params.params, { tool: 'tool.Basswood_FEM4', targetDepthMm: 3, pathType: 'outline', tabs: true });
    t.end();
});
