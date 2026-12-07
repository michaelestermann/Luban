import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import rangeCheck from 'range_check';

import DataStorage from '../../DataStorage';
import logger from '../../lib/logger';
import type SocketServer from '../../lib/SocketManager';
import { createRelay } from './relay';

const log = logger('service:agent');

export const AGENT_FILE = 'agent.json';
const LOOPBACK = ['127.0.0.1/8', '::1/128', '::ffff:127.0.0.1/104'];

const relay = createRelay();

function writeAgentFile(port: number, token: string): void {
    const file = path.join(DataStorage.userDataDir, AGENT_FILE);
    fs.writeFileSync(file, JSON.stringify({ port, token, pid: process.pid }), { mode: 0o600 });
    fs.chmodSync(file, 0o600);
}

/**
 * The AI agent channel: `luban-mcp` connects to the `/agent` namespace with the token from agent.json, the
 * renderer registers on the default namespace as the host that runs the commands.
 */
export function registerAgent(socketServer: SocketServer, port: number): void {
    const token = crypto.randomBytes(24).toString('hex');
    try {
        writeAgentFile(port, token);
    } catch (e) {
        log.error(`Cannot write ${AGENT_FILE}: ${e}`);
    }

    socketServer.registerEvent('agent:host:register', (socket) => relay.setHost(socket));
    socketServer.registerEvent('agent:host:result', (socket, payload) => relay.result(payload));
    socketServer.on('disconnection', (socket) => relay.hostGone(socket.id));

    const namespace = socketServer.of('/agent');
    namespace.use((socket, next) => {
        const address = socket.handshake.address;
        const isLocal = LOOPBACK.some(range => rangeCheck.inRange(address, range));
        if (!isLocal || socket.handshake.auth?.token !== token) {
            log.warn(`Agent connection refused from ${address}`);
            next(new Error('agent: unauthorized'));
            return;
        }
        next();
    });
    namespace.on('connection', (socket) => {
        log.info('Agent client connected');
        socket.on('call', ({ method, params, timeoutMs }: { method?: string; params?: Record<string, unknown>; timeoutMs?: number } = {}, ack) => {
            if (typeof ack !== 'function') {
                return;
            }
            relay.call(method, params, timeoutMs)
                .then(result => ack({ result }))
                .catch(error => ack({ error: error.message }));
        });
        socket.on('ready', (ack) => typeof ack === 'function' && ack({ ready: relay.hasHost() }));
    });
}
