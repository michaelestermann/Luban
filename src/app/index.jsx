// before any module creates three.js colors
import './lib/threejs/legacy-look';
import series from 'async/series';
import i18next from 'i18next';
import LanguageDetector from 'i18next-browser-languagedetector';
import i18nHttpApi from 'i18next-http-backend';
import isElectron from 'is-electron';
import React from 'react';
import { createRoot } from 'react-dom/client';
import { initReactI18next } from 'react-i18next';
import { Provider } from 'react-redux';

import settings from './config/settings';
import { controller } from './communication/socket-communication';
import { initialize } from './lib/gaEvent';
import log from './lib/log';
import user from './lib/user';
import reduxStore from './store';
import { machineStore } from './store/local-storage';
import './styles/app.styl';
import './styles/vendor.styl';
import workerManager from './lib/manager/workerManager';
import { startAgentHost } from './lib/agent/host';
import App from './ui/App';
import AntdProvider from './ui/AntdProvider';


// Electron 32 removed File.path; Luban reads it on dropped and picked files in many places
function setupFilePath() {
    if (isElectron() && !Object.getOwnPropertyDescriptor(File.prototype, 'path')) {
        const { webUtils } = window.require('electron');
        Object.defineProperty(File.prototype, 'path', {
            get() {
                return webUtils.getPathForFile(this);
            },
        });
    }
}

function setupLog() {
    log.setLevel(settings.log.level);
}

async function setupI18next() {
    return new Promise((resolve) => {
        i18next
            .use(i18nHttpApi)
            .use(LanguageDetector)
            .use(initReactI18next)
            .init(settings.i18next, () => {
                resolve();
            });
    });
}

function setupWorkerManager() {
    workerManager.initPool();
}

async function setup() {
    log.info('Bootstrap');

    setupFilePath();

    // Setup log level
    setupLog();

    // Setup i18n
    await setupI18next();

    // Setup worker
    setupWorkerManager();

    log.info('Bootstrap finished.');
}

series([
    // not an async function: the async library would then pass no callback
    (next) => {
        setup().then(() => next(), next);
    },
    (next) => {
        const token = machineStore.get('session.token');
        user.signin({ token: token })
            .then(({ authenticated }) => {
                if (authenticated) {
                    log.error('Create and establish a WebSocket connection');
                    controller.connect(() => {
                        next();
                    });
                    return;
                }
                next();
            });
    },
], () => {
    log.info(`Launching Snapmaker Luban v${settings.version}...`);

    // Prevent browser from loading a drag-and-dropped file
    // http://stackoverflow.com/questions/6756583/prevent-browser-from-loading-a-drag-and-dropped-file
    window.addEventListener('dragover', (e) => {
        e = e || window.event;
        e.preventDefault();
    }, false);

    window.addEventListener('drop', (e) => {
        e = e || window.event;
        e.preventDefault();
    }, false);

    // Hide loading
    const loading = document.getElementById('loading');
    loading && loading.remove();

    // Change background color after loading complete
    const body = document.querySelector('body');
    body.style.backgroundColor = '#f8f8f8'; // sidebar background color

    const container = document.createElement('div');
    document.body.appendChild(container);
    const userId = machineStore.get('userId');
    initialize(userId);

    createRoot(container).render(
        <AntdProvider>
            <Provider store={reduxStore}>
                <App />
            </Provider>
        </AntdProvider>
    );

    // the AI agent channel (luban-mcp) runs the desktop app only
    if (isElectron()) {
        startAgentHost(reduxStore);
    }
});
