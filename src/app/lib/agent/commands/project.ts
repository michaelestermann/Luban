import { actions as projectActions } from '../../../flux/project';
import tabsActions, { busyHeads } from '../../../flux/project/actions-tabs';
import { documentDisplayName } from '../../../flux/project/tabs-model';
import i18n from '../../i18n';
import { projectSavePath } from '../project-path';
import type { CommandRegistry } from '../registry';
import type { StoreLike } from '../wait';
import { currentMode, hashHistory, switchMode } from './app';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyState = any;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Store = StoreLike<AnyState> & { dispatch: (action: any) => any };
type Head = 'printing' | 'laser' | 'cnc';

const HEADS: Head[] = ['printing', 'laser', 'cnc'];

const headOf = (mode?: string): Head => {
    const head = (mode || currentMode()) as Head;
    if (!HEADS.includes(head)) {
        throw new Error('Name the project\'s mode (printing, laser or cnc); the active page has no project.');
    }
    return head;
};

export function registerProjectCommands(registry: CommandRegistry, store: Store): void {
    const tabs = () => store.getState().project?.tabs;
    const nameOf = (id: string) => documentDisplayName(tabs().documents[id], i18n._('key-Tabs/Untitled'));

    registry.register<{ mode?: Head; path?: string; overwrite?: boolean }>({
        id: 'app.project.save',
        label: 'Save the project',
        doc: 'Save the project of a mode (default: the active page) as a Luban project file. With a file already: saves to it. '
            + 'Never saved: give `path` (ask the user where; e.g. ~/Documents/name). `path` also saves it under a new name. '
            + 'An existing other file is only replaced with overwrite: true.',
        cls: 'edit',
        params: {
            type: 'object',
            properties: {
                mode: { type: 'string', enum: HEADS },
                path: { type: 'string' },
                overwrite: { type: 'boolean' }
            }
        },
        handler: async ({ mode, path, overwrite }) => {
            const head = headOf(mode);
            await switchMode(store, head);
            if (!store.getState()[head].modelGroup?.hasModelWhole?.()) {
                throw new Error(`The ${head} project is empty; there is nothing to save.`);
            }
            const { openedFile } = store.getState().project[head];
            if (!path) {
                if (!openedFile) {
                    throw new Error('This project was never saved. Ask the user where to save it and pass `path`.');
                }
                await store.dispatch(projectActions.save(head));
                return { saved: true, file: openedFile.path };
            }
            const fs = window.require('fs');
            const nodePath = window.require('path');
            const { app } = window.require('@electron/remote');
            const file = projectSavePath(path, head, app.getPath('home'));
            if (!fs.existsSync(nodePath.dirname(file))) {
                throw new Error(`The folder ${nodePath.dirname(file)} does not exist.`);
            }
            if (fs.existsSync(file) && file !== openedFile?.path && !overwrite) {
                throw new Error(`${file} exists already. Ask the user; pass overwrite: true to replace it.`);
            }
            await store.dispatch(projectActions.saveToPath(head, file));
            return { saved: true, file };
        }
    });

    registry.register<{ id?: string; discard?: boolean }>({
        id: 'app.project.close',
        label: 'Close a project tab',
        doc: 'Close a project tab (`id` from app.projects.list; default: the project of the active page). A project with unsaved '
            + 'changes is not closed: save it first (app.project.save), or pass discard: true only when the user agreed to lose them.',
        cls: 'edit',
        params: { type: 'object', properties: { id: { type: 'string' }, discard: { type: 'boolean' } } },
        handler: async ({ id, discard }) => {
            const t = tabs();
            const docId = id || (HEADS.includes(currentMode() as Head) ? t?.activeDocByHead?.[currentMode()] : undefined);
            const meta = docId && t?.documents?.[docId];
            if (!meta) {
                throw new Error(id ? `No open project "${id}". Use app.projects.list.` : 'No project is shown. Pass its id from app.projects.list.');
            }
            const head: Head = meta.headType;
            const name = nameOf(docId);
            const isLive = () => tabs().activeDocByHead?.[head] === docId;
            if (isLive() && busyHeads(store.getState()).includes(head)) {
                throw new Error(`${name} is still calculating (slicing, toolpaths or G-code). Close it when that is done.`);
            }
            const unsaved = isLive() ? !!store.getState().project[head]?.unSaved : !!meta.unSaved;
            if (unsaved && !discard) {
                throw new Error(`${name} has unsaved changes. Save it first (app.project.save), or pass discard: true if the user `
                    + 'agreed to lose them.');
            }
            if (unsaved) {
                // the unsaved changes are given up: closing must not ask about them
                if (!isLive()) {
                    await store.dispatch(tabsActions.activateTab(docId, hashHistory));
                }
                store.dispatch(projectActions.updateState(head, { unSaved: false }));
            }
            const closed = await store.dispatch(tabsActions.closeDocument(docId, hashHistory));
            if (!closed) {
                throw new Error(`Luban did not close ${name}.`);
            }
            return { closed: name, mode: currentMode() };
        }
    });
}
