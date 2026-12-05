import fs from 'fs';
import path from 'path';
import { app, ipcMain, nativeImage } from 'electron';

/** Luban was started by luban-mcp to work without a window. */
export const isHiddenLaunch = (argv) => argv.includes('--hidden');

const state = { hidden: false };

export const startedHidden = () => state.hidden;

/** Show the window of a hidden Luban (the user asked for it, opened Luban or an approval needs it). */
export const revealWindow = (window) => {
    if (!window || window.isDestroyed()) {
        return;
    }
    state.hidden = false;
    if (app.dock) {
        app.dock.show();
    }
    window.show();
    window.focus();
};

export const hideForAgent = () => {
    state.hidden = true;
    if (app.dock) {
        app.dock.hide();
    }
};

/** IPC for the renderer's agent host: show the window and capture it as a PNG data URL. */
export const registerAgentWindowIpc = (getWindow) => {
    ipcMain.on('agent:show-window', () => revealWindow(getWindow()));
    // previews and screenshots wait for frames, which Chromium pauses for a hidden, minimised or covered window
    ipcMain.on('agent:keep-rendering', () => {
        const window = getWindow();
        if (window && !window.isDestroyed()) {
            window.webContents.setBackgroundThrottling(false);
        }
    });
    ipcMain.handle('agent:capture', async (event, { maxWidth = 1000 } = {}) => {
        const window = getWindow();
        let image = await window.webContents.capturePage();
        const { width } = image.getSize();
        if (width > maxWidth) {
            image = nativeImage.createFromBuffer(image.resize({ width: maxWidth }).toPNG());
        }
        return image.toDataURL();
    });
};

/** How an AI client starts luban-mcp: this app's Electron run as Node with the bundled script. */
export const mcpServerCommand = (mainDir) => {
    const candidates = [
        path.join(mainDir, 'agent-mcp', 'luban-mcp.js'),
        path.resolve(mainDir, '..', '..', 'src', 'agent-mcp', 'luban-mcp.js')
    ];
    const script = candidates.find((file) => fs.existsSync(file)) || candidates[0];
    return { command: process.execPath, args: [script], env: { ELECTRON_RUN_AS_NODE: '1', LUBAN_USER_DATA: app.getPath('userData') } };
};

export const registerMcpCommandIpc = (mainDir) => {
    ipcMain.handle('agent:mcp-command', () => mcpServerCommand(mainDir));
};
