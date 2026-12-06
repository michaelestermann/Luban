#!/usr/bin/env node
/* eslint-disable no-console */
/**
 * luban-mcp: the MCP server (stdio, JSON-RPC 2.0) that lets AI clients control Snapmaker Luban.
 * Runs on Node 16 (Electron's Node with ELECTRON_RUN_AS_NODE=1). It connects to the running Luban through the
 * `/agent` Socket.io namespace (port and token from <userData>/agent.json) and starts Luban hidden if needed.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const childProcess = require('child_process');

const PROTOCOL_VERSIONS = ['2025-06-18', '2025-03-26', '2024-11-05'];
const SERVER_INFO = { name: 'luban', version: '4.18.0' };
const START_TIMEOUT_MS = 90000;

const INSTRUCTIONS = 'Snapmaker Luban: 3D printing, laser and CNC for Snapmaker machines. Call `guide` first. '
    + 'Ask the user which material is loaded before slicing; never start a machine without the user knowing.';

const TOOLS = [
    {
        name: 'guide',
        description: 'How to use Luban through these tools: workflows, the material dialogue, access levels and safety. Read it first.',
        inputSchema: { type: 'object', properties: {} }
    },
    {
        name: 'status',
        description: 'Luban now: mode, machine and toolhead, machine connection, selection, and your access level.',
        inputSchema: { type: 'object', properties: {} }
    },
    {
        name: 'find_commands',
        description: 'Search Luban\'s commands by words (e.g. "material", "slice", "laser preset"). Returns id, access class, doc and parameters.',
        inputSchema: {
            type: 'object',
            required: ['query'],
            properties: { query: { type: 'string' }, limit: { type: 'integer', minimum: 1, maximum: 50 } }
        }
    },
    {
        name: 'call_command',
        description: 'Run one Luban command by id with its params. For import commands pass `path` (relative to your working directory) instead of `dataBase64`.',
        inputSchema: {
            type: 'object',
            required: ['id'],
            properties: { id: { type: 'string' }, params: { type: 'object' } }
        }
    },
    {
        name: 'batch',
        description: 'Run several commands in order; stops at the first failure and reports what ran.',
        inputSchema: {
            type: 'object',
            required: ['steps'],
            properties: {
                steps: {
                    type: 'array',
                    items: { type: 'object', required: ['id'], properties: { id: { type: 'string' }, params: { type: 'object' } } }
                }
            }
        }
    },
    {
        name: 'list_materials',
        description: 'The filament presets for the active 3D printer and the selected ones. Use it to ask the user which material is loaded.',
        inputSchema: { type: 'object', properties: {} }
    },
    {
        name: 'print_model',
        description: 'Load model files (STL, OBJ, 3MF) onto the 3D printing plate, set material and quality, arrange and slice. '
            + 'Returns print time, filament use and model sizes. Adds to the plate unless clear is true.',
        inputSchema: {
            type: 'object',
            required: ['files'],
            properties: {
                files: { type: 'array', items: { type: 'string' }, description: 'paths, relative to your working directory' },
                material: { type: 'string', description: 'material preset id from list_materials' },
                quality: { type: 'string', description: 'quality preset id (printing.quality.list)' },
                arrange: { type: 'boolean', description: 'arrange the plate (default true)' },
                clear: { type: 'boolean', description: 'remove the models already on the plate first (default false)' }
            }
        }
    },
    {
        name: 'list_laser_presets',
        description: 'The laser material presets for the active laser module (material, operation such as cutting or engraving, thickness, '
            + 'speed, power, passes). Use it to ask the user which material and thickness they laser.',
        inputSchema: { type: 'object', properties: {} }
    },
    {
        name: 'laser_job',
        description: 'Laser an SVG or image: imports the files onto the laser canvas, creates one toolpath with the preset (from '
            + 'list_laser_presets, matching the user\'s material and thickness) and generates the G-code. Returns the time and object sizes.',
        inputSchema: {
            type: 'object',
            required: ['files', 'preset'],
            properties: {
                files: { type: 'array', items: { type: 'string' }, description: 'SVG, DXF, PNG or JPG paths, relative to your working directory' },
                preset: { type: 'string', description: 'preset id from list_laser_presets' },
                mode: { type: 'string', enum: ['vector', 'greyscale', 'bw', 'halftone'], description: 'how bitmaps are lasered (SVG is vector)' },
                clear: { type: 'boolean', description: 'remove the objects and toolpaths already in the laser project first (default false)' }
            }
        }
    },
    {
        name: 'list_cnc_tools',
        description: 'The CNC tool presets: material and bit (flat end mill, ball end mill, V-bit, diameter) with their speeds and step down. '
            + 'Use it to ask the user which material and which bit they use.',
        inputSchema: { type: 'object', properties: {} }
    },
    {
        name: 'cnc_job',
        description: 'Carve or cut an SVG (or carve an image as a relief) with the CNC: imports the files, creates one toolpath with the tool '
            + '(from list_cnc_tools), method and depth, and generates the G-code. Returns the time and object sizes.',
        inputSchema: {
            type: 'object',
            required: ['files', 'tool', 'depth_mm'],
            properties: {
                files: { type: 'array', items: { type: 'string' }, description: 'SVG, DXF, PNG or JPG paths, relative to your working directory' },
                tool: { type: 'string', description: 'tool id from list_cnc_tools' },
                path_type: {
                    type: 'string',
                    enum: ['path', 'outline', 'inside', 'pocket', 'drill'],
                    description: 'path: on the line, outline: cut out around, inside: cut the inside out, pocket: clear the area, drill: holes'
                },
                depth_mm: { type: 'number', description: 'carving depth; to cut through, the material thickness' },
                tabs: { type: 'boolean', description: 'keep cut-out parts attached with tabs' },
                clear: { type: 'boolean', description: 'remove the objects and toolpaths already in the CNC project first (default false)' }
            }
        }
    },
    {
        name: 'find_machines',
        description: 'Search the local network for Snapmaker machines and list them (name, IP address).',
        inputSchema: { type: 'object', properties: { seconds: { type: 'integer', minimum: 1, maximum: 15 } } }
    },
    {
        name: 'machine_status',
        description: 'The connected machine: job state, progress, temperatures, toolhead, enclosure door, emergency stop.',
        inputSchema: { type: 'object', properties: {} }
    },
    {
        name: 'connect_machine',
        description: 'Connect Luban to a machine by IP address or name (from find_machines). The first connection must be confirmed on the '
            + 'machine\'s touchscreen: tell the user before calling. Needs "Edit and execute" access.',
        inputSchema: { type: 'object', properties: { address: { type: 'string' }, name: { type: 'string' } } }
    },
    {
        name: 'start_job',
        description: 'Start the last print slice or laser/CNC G-code on the machine: connects first if an address is given, loads it into the workspace '
            + 'and starts it. Under "Ask first" the user approves the whole job once. Needs "Edit and execute" access.',
        inputSchema: {
            type: 'object',
            properties: {
                address: { type: 'string', description: 'machine IP, if Luban is not connected yet' },
                from: { type: 'string', enum: ['printing', 'laser', 'cnc'], description: 'which G-code: the last print slice, laser or CNC job (default: the mode shown)' },
                use_loaded: { type: 'boolean', description: 'start the G-code already loaded in the workspace instead of the last slice' },
                laser_focus: {
                    type: 'string',
                    enum: ['current_height', 'material_thickness'],
                    description: 'Snapmaker 2.0 lasers only: focus at the height the user set by hand, or from the material thickness'
                },
                material_thickness_mm: { type: 'number', description: 'with laser_focus "material_thickness"' }
            }
        }
    },
    {
        name: 'pause_job',
        description: 'Pause the running job. Always allowed.',
        inputSchema: { type: 'object', properties: {} }
    },
    {
        name: 'resume_job',
        description: 'Resume a paused job. Needs "Edit and execute" access.',
        inputSchema: { type: 'object', properties: {} }
    },
    {
        name: 'stop_job',
        description: 'Stop the running or paused job. Always allowed.',
        inputSchema: { type: 'object', properties: {} }
    },
    {
        name: 'save_project',
        description: 'Save a project (printing, laser or cnc; default: the active page) as a Luban project file. With a file already: '
            + 'saves to it. Never saved: give `path` (ask the user where). An existing other file is replaced only with overwrite.',
        inputSchema: {
            type: 'object',
            properties: {
                mode: { type: 'string', enum: ['printing', 'laser', 'cnc'] },
                path: { type: 'string', description: 'Where to save it (absolute, ~/..., or relative to your working directory)' },
                overwrite: { type: 'boolean' }
            }
        }
    },
    {
        name: 'close_project',
        description: 'Close a project tab (id from list via call_command app.projects.list; default: the active page\'s project). '
            + 'Unsaved changes: save first, or discard: true only when the user agreed to lose them.',
        inputSchema: { type: 'object', properties: { id: { type: 'string' }, discard: { type: 'boolean' } } }
    },
    {
        name: 'preview',
        description: 'A screenshot of the Luban window: the plate, the sliced preview, the laser canvas or the workspace.',
        inputSchema: { type: 'object', properties: { maxWidth: { type: 'integer', minimum: 200, maximum: 2000 } } }
    }
];

function defaultUserDataDir() {
    if (process.env.LUBAN_USER_DATA) {
        return process.env.LUBAN_USER_DATA;
    }
    const home = os.homedir();
    if (process.platform === 'darwin') {
        return path.join(home, 'Library', 'Application Support', 'snapmaker-luban');
    }
    if (process.platform === 'win32') {
        return path.join(process.env.APPDATA || path.join(home, 'AppData', 'Roaming'), 'snapmaker-luban');
    }
    return path.join(process.env.XDG_CONFIG_HOME || path.join(home, '.config'), 'snapmaker-luban');
}

function readAgentFile() {
    try {
        return JSON.parse(fs.readFileSync(path.join(defaultUserDataDir(), 'agent.json'), 'utf8'));
    } catch (e) {
        return null;
    }
}

function launchLuban() {
    if (process.env.LUBAN_APP) {
        const child = childProcess.spawn(process.env.LUBAN_APP, ['--hidden'], { detached: true, stdio: 'ignore', shell: true });
        child.unref();
        return;
    }
    if (process.platform === 'darwin') {
        childProcess.spawn('open', ['-g', '-a', 'Snapmaker Luban', '--args', '--hidden'], { detached: true, stdio: 'ignore' }).unref();
        return;
    }
    const exe = process.platform === 'win32'
        ? path.join(process.env.LOCALAPPDATA || '', 'Programs', 'snapmaker-luban', 'Snapmaker Luban.exe')
        : 'snapmaker-luban';
    childProcess.spawn(exe, ['--hidden'], { detached: true, stdio: 'ignore' }).unref();
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** The connection to Luban's agent namespace; connects (and starts Luban) on first use. */
function createLubanConnection() {
    const { io } = require('socket.io-client');
    let socket = null;
    let launched = false;

    const tryConnect = (info) => new Promise((resolve) => {
        const s = io(`http://127.0.0.1:${info.port}/agent`, { auth: { token: info.token }, reconnection: false, timeout: 3000 });
        s.once('connect', () => resolve(s));
        s.once('connect_error', () => {
            s.close();
            resolve(null);
        });
    });

    const hostReady = (s) => new Promise((resolve) => {
        s.timeout(3000).emit('ready', (err, reply) => resolve(!err && reply && reply.ready));
    });

    async function ensure() {
        if (socket && socket.connected) {
            return socket;
        }
        const deadline = Date.now() + START_TIMEOUT_MS;
        while (Date.now() < deadline) {
            const info = readAgentFile();
            const s = info ? await tryConnect(info) : null;
            if (s) {
                while (Date.now() < deadline) {
                    if (await hostReady(s)) {
                        socket = s;
                        return socket;
                    }
                    await sleep(1000);
                }
                s.close();
                break;
            }
            if (!launched) {
                launched = true;
                launchLuban();
            }
            await sleep(1500);
        }
        throw new Error('Could not reach Snapmaker Luban. Is it installed? Start it once by hand, then try again.');
    }

    return {
        async call(method, params, timeoutMs = 15 * 60 * 1000) {
            const s = await ensure();
            const reply = await new Promise((resolve, reject) => {
                s.timeout(timeoutMs + 5000).emit('call', { method, params, timeoutMs }, (err, r) => (err ? reject(new Error(`${method}: Luban did not answer`)) : resolve(r)));
            });
            if (reply.error) {
                throw new Error(reply.error);
            }
            return reply.result;
        },
        close() {
            socket && socket.close();
        }
    };
}

function resolveFile(cwd, file) {
    const full = path.resolve(cwd, file);
    if (!fs.existsSync(full)) {
        throw new Error(`File not found: ${full}`);
    }
    return { name: path.basename(full), dataBase64: fs.readFileSync(full).toString('base64') };
}

/** Import commands take `path`; send the file's bytes instead (Luban never opens paths for the agent). */
function withFileData(cwd, id, params) {
    if (params && typeof params.path === 'string' && /\.import$/.test(id)) {
        const { path: file, ...rest } = params;
        return { ...rest, ...resolveFile(cwd, file) };
    }
    return params || {};
}

const text = (value) => ({ type: 'text', text: typeof value === 'string' ? value : JSON.stringify(value, null, 1) });

/** Turn a host reply into MCP content (a data URL image becomes an image block). */
function toContent(reply) {
    const { result, context } = reply || {};
    const content = [];
    if (result && typeof result.image === 'string' && result.image.startsWith('data:image/')) {
        const [, mimeType, data] = /^data:([^;]+);base64,(.*)$/.exec(result.image) || [];
        if (data) {
            content.push({ type: 'image', data, mimeType });
        }
        const { image, ...rest } = result;
        if (Object.keys(rest).length) {
            content.push(text(rest));
        }
    } else {
        content.push(text(result === undefined ? { ok: true } : result));
    }
    if (context) {
        content.push(text({ context }));
    }
    return content;
}

const APPROVAL_SCHEMA = {
    type: 'object',
    properties: { approve: { type: 'boolean', title: 'Allow', description: 'Allow Luban to do this', default: false } },
    required: ['approve']
};

function createServer({ luban, cwd = process.cwd(), guideText, request = null }) {
    let clientCapabilities = {};

    /** Ask the user to approve a machine action: in the AI client (elicitation) if it can, else in Luban's own dialog. */
    async function askApproval({ token, summary }) {
        if (clientCapabilities.elicitation && request) {
            try {
                const answer = await request('elicitation/create', {
                    message: `Luban asks for your approval:\n${summary}`,
                    requestedSchema: APPROVAL_SCHEMA
                });
                const approved = answer && answer.action === 'accept' && answer.content && answer.content.approve === true;
                await luban.call(approved ? 'approval.grant' : 'approval.decline', { token });
                return approved;
            } catch (e) {
                // the client could not show it: Luban asks instead
            }
        }
        const reply = await luban.call('approval.dialog', { token }, 10 * 60 * 1000);
        return !!(reply.result && reply.result.approved) || (reply.result && reply.result.expired ? 'expired' : false);
    }

    /** A host call that may answer needsApproval: get the user's approval, then call again with the token. */
    async function withApproval(method, params) {
        const reply = await luban.call(method, params);
        const needs = reply && reply.result && reply.result.needsApproval;
        if (!needs) {
            return reply;
        }
        const approved = await askApproval(needs);
        if (approved === 'expired') {
            throw new Error(`The user did not answer the approval in Luban within 5 minutes: ${needs.summary}`);
        }
        if (!approved) {
            throw new Error(`The user did not approve: ${needs.summary}`);
        }
        return luban.call(method, { ...params, approvalToken: needs.token });
    }

    const callCommand = (id, params) => withApproval('call', { id, params: withFileData(cwd, id, params) });

    const batchOf = async (steps) => {
        const reply = await withApproval('batch', { steps });
        const { failed } = reply.result || {};
        if (failed) {
            throw new Error(`${failed.id} failed: ${failed.error}`);
        }
        return reply;
    };

    const tools = {
        guide: async () => [text(guideText())],
        status: async () => {
            const [reply, policy] = [await callCommand('app.status', {}), await luban.call('policy', {})];
            return toContent({ result: { ...reply.result, access: policy.result }, context: undefined });
        },
        find_commands: async ({ query, limit }) => toContent(await luban.call('find', { query, limit })),
        call_command: async ({ id, params }) => toContent(await callCommand(id, params)),
        batch: async ({ steps }) => toContent(await withApproval('batch', {
            steps: steps.map((step) => ({ id: step.id, params: withFileData(cwd, step.id, step.params) }))
        })),
        list_materials: async () => toContent(await callCommand('printing.materials.list', {})),
        print_model: async ({ files, material, quality, arrange = true, clear = false }) => {
            if (!Array.isArray(files) || !files.length) {
                throw new Error('files: give at least one model file');
            }
            const payloads = files.map((file) => resolveFile(cwd, file));
            await callCommand('app.switch_mode', { mode: 'printing' });
            if (clear) {
                await callCommand('printing.models.clear', {});
            }
            for (const payload of payloads) {
                await luban.call('call', { id: 'printing.model.import', params: payload });
            }
            if (material) {
                await callCommand('printing.material.set', { id: material });
            }
            if (quality) {
                await callCommand('printing.quality.set', { id: quality });
            }
            if (arrange) {
                await callCommand('printing.arrange', {});
            }
            const models = await callCommand('printing.models.list', {});
            const slice = await callCommand('printing.slice', {});
            return toContent({ result: { ...slice.result, models: models.result.models }, context: slice.context });
        },
        preview: async ({ maxWidth }) => toContent(await callCommand('app.screenshot', maxWidth ? { maxWidth } : {})),
        list_laser_presets: async () => toContent(await callCommand('laser.presets.list', {})),
        laser_job: async ({ files, preset, mode, clear = false }) => {
            if (!Array.isArray(files) || !files.length) {
                throw new Error('files: give at least one SVG or image file');
            }
            const payloads = files.map((file) => resolveFile(cwd, file));
            await callCommand('app.switch_mode', { mode: 'laser' });
            if (clear) {
                await callCommand('laser.toolpaths.clear', {});
                await callCommand('laser.models.clear', {});
            }
            for (const payload of payloads) {
                await callCommand('laser.image.import', { ...payload, ...(mode ? { mode } : {}) });
            }
            const toolPath = await callCommand('laser.toolpath.create', { preset });
            const models = await callCommand('laser.models.list', {});
            const gcode = await callCommand('laser.gcode.generate', {});
            return toContent({
                result: { ...gcode.result, preset: toolPath.result.preset, models: models.result.models },
                context: gcode.context
            });
        },
        list_cnc_tools: async () => toContent(await callCommand('cnc.tools.list', {})),
        cnc_job: async ({ files, tool, path_type: pathType, depth_mm: depthMm, tabs, clear = false }) => {
            if (!Array.isArray(files) || !files.length) {
                throw new Error('files: give at least one SVG or image file');
            }
            const payloads = files.map((file) => resolveFile(cwd, file));
            await callCommand('app.switch_mode', { mode: 'cnc' });
            if (clear) {
                await callCommand('cnc.toolpaths.clear', {});
                await callCommand('cnc.models.clear', {});
            }
            for (const payload of payloads) {
                await callCommand('cnc.image.import', payload);
            }
            const toolPath = await callCommand('cnc.toolpath.create', {
                tool, targetDepthMm: depthMm, ...(pathType ? { pathType } : {}), ...(tabs !== undefined ? { tabs } : {})
            });
            const models = await callCommand('cnc.models.list', {});
            const gcode = await callCommand('cnc.gcode.generate', {});
            return toContent({
                result: { ...gcode.result, tool: toolPath.result.tool, models: models.result.models },
                context: gcode.context
            });
        },
        find_machines: async ({ seconds }) => toContent(await callCommand('machine.discover', seconds ? { seconds } : {})),
        machine_status: async () => toContent(await callCommand('machine.status', {})),
        connect_machine: async ({ address, name }) => toContent(await callCommand('machine.connect', { ...(address ? { address } : {}), ...(name ? { name } : {}) })),
        start_job: async ({ address, from, use_loaded: useLoaded = false, laser_focus: laserFocus, material_thickness_mm: materialThicknessMm }) => {
            const status = await callCommand('machine.status', {});
            const steps = [];
            if (!status.result.connected) {
                if (!address) {
                    throw new Error('Luban is not connected to a machine. Give the machine address (find_machines lists them).');
                }
                steps.push({ id: 'machine.connect', params: { address } });
            }
            if (!useLoaded) {
                steps.push({ id: 'machine.job.load', params: from ? { from } : {} });
            }
            const start = {};
            if (laserFocus) {
                start.laserFocus = laserFocus;
            }
            if (materialThicknessMm !== undefined) {
                start.materialThicknessMm = materialThicknessMm;
            }
            steps.push({ id: 'machine.job.start', params: start });
            const reply = await batchOf(steps);
            const last = reply.result.completed[reply.result.completed.length - 1];
            return toContent({ result: last.result, context: reply.context });
        },
        pause_job: async () => toContent(await callCommand('machine.job.pause', {})),
        resume_job: async () => toContent(await callCommand('machine.job.resume', {})),
        stop_job: async () => toContent(await callCommand('machine.job.stop', {})),
        save_project: async ({ mode, path: file, overwrite }) => {
            const params = { mode, overwrite };
            if (file) {
                params.path = file.startsWith('~') || path.isAbsolute(file) ? file : path.resolve(cwd, file);
            }
            return toContent(await callCommand('app.project.save', params));
        },
        close_project: async ({ id, discard }) => toContent(await callCommand('app.project.close', { id, discard }))
    };

    async function handle(message) {
        const { id, method, params = {} } = message;
        const reply = (result) => ({ jsonrpc: '2.0', id, result });
        const fail = (code, msg) => ({ jsonrpc: '2.0', id, error: { code, message: msg } });
        switch (method) {
            case 'initialize': {
                const asked = params.protocolVersion;
                clientCapabilities = params.capabilities || {};
                return reply({
                    protocolVersion: PROTOCOL_VERSIONS.includes(asked) ? asked : PROTOCOL_VERSIONS[0],
                    capabilities: { tools: {} },
                    serverInfo: SERVER_INFO,
                    instructions: INSTRUCTIONS
                });
            }
            case 'notifications/initialized':
            case 'notifications/cancelled':
                return null;
            case 'ping':
                return reply({});
            case 'tools/list':
                return reply({ tools: TOOLS });
            case 'tools/call': {
                const tool = tools[params.name];
                if (!tool) {
                    return fail(-32602, `Unknown tool: ${params.name}`);
                }
                try {
                    return reply({ content: await tool(params.arguments || {}) });
                } catch (e) {
                    return reply({ content: [text(e.message || String(e))], isError: true });
                }
            }
            default:
                return id === undefined ? null : fail(-32601, `Method not found: ${method}`);
        }
    }

    return { handle };
}

function main() {
    const guidePath = path.join(__dirname, 'guide.md');
    const write = (message) => process.stdout.write(`${JSON.stringify(message)}\n`);
    // requests from this server to the client (elicitation), answered by messages with our id and no method
    const outgoing = new Map();
    let nextRequestId = 1;
    const request = (method, params) => new Promise((resolve, reject) => {
        const id = `luban-${nextRequestId++}`;
        outgoing.set(id, { resolve, reject });
        write({ jsonrpc: '2.0', id, method, params });
    });
    const server = createServer({
        luban: createLubanConnection(),
        guideText: () => fs.readFileSync(guidePath, 'utf8'),
        request
    });
    let buffer = '';
    process.stdin.setEncoding('utf8');
    process.stdin.on('data', (chunk) => {
        buffer += chunk;
        let newline = buffer.indexOf('\n');
        while (newline >= 0) {
            const line = buffer.slice(0, newline).trim();
            buffer = buffer.slice(newline + 1);
            if (line) {
                let message = null;
                try {
                    message = JSON.parse(line);
                } catch (e) {
                    process.stdout.write(`${JSON.stringify({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } })}\n`);
                }
                if (message && !message.method && outgoing.has(message.id)) {
                    const { resolve, reject } = outgoing.get(message.id);
                    outgoing.delete(message.id);
                    if (message.error) {
                        reject(new Error(message.error.message));
                    } else {
                        resolve(message.result);
                    }
                } else if (message) {
                    server.handle(message).then((response) => {
                        if (response) {
                            write(response);
                        }
                    });
                }
            }
            newline = buffer.indexOf('\n');
        }
    });
    process.stdin.on('end', () => process.exit(0));
}

module.exports = { createServer, TOOLS, withFileData, toContent };

if (require.main === module) {
    main();
}
