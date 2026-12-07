import { Machine } from '@snapmaker/luban-platform';
import PropTypes from 'prop-types';
import React from 'react';
import { connect, useSelector } from 'react-redux';
import { Outlet, RouterProvider, createHashRouter, useRouteError } from 'react-router';

import { actions as appGlobalActions } from '../flux/app-global';
import { actions as cncActions } from '../flux/cnc';
import { actions as editorActions } from '../flux/editor';
import { actions as laserActions } from '../flux/laser';
import { actions as machineActions } from '../flux/machine';
import { actions as printingActions } from '../flux/printing';
import { actions as settingActions } from '../flux/setting';
import { actions as textActions } from '../flux/text';
import { actions as workspaceActions } from '../flux/workspace';
import { Canvas2dZoom } from '../lib/canvas2d-zoom';
import { logErrorToGA } from '../lib/gaEvent';
import { PREDEFINED_SHORTCUT_ACTIONS, ShortcutHandlerPriority, ShortcutManager } from '../lib/shortcut';
import UniApi from '../lib/uni-api';
import { SnapmakerRayMachine } from '../machines';
import { ToastContainer } from './components/Toast';
import AppLayout from './layouts/AppLayout';
import TabShell from './layouts/tab-shell/TabShell';
import HomePage from './pages/HomePage';
import Settings from './pages/global-modals/settings-modal';
import Workspace from './pages/Workspace';
import { CNCMainPage } from './pages/cnc-main';
import { LaserMainPage } from './pages/laser-main';
import { LaserWorkspaceRay } from './pages/laser-workspace-ray';
import { PrintMainPage } from './pages/print-main';
import log from '../lib/log';
import { bindRouter } from '../lib/router';


// Register Canvas2dZoom with tag name '', it will defaults to <canvas2d-zoom>
Canvas2dZoom.register('');


interface AppProps {
    enableShortcut: boolean;
    menuDisabledCount?: number;
}

// 4.17 tabs: the edit page of a mode is mounted again when another document of that mode becomes live,
// or when the machine changes (its init reads the machine)
const selectDocKey = (head: string) => (state) => {
    const { series, toolHead } = state.machine;
    return `${state.project.tabs.activeDocByHead[head] ?? 'none'}|${series}|${toolHead?.[`${head}Toolhead`] ?? ''}`;
};

const DocumentPage: React.FC<{ head: string; page: React.ComponentType }> = ({ head, page: Page }) => {
    const docKey = useSelector(selectDocKey(head));
    return <Page key={docKey} />;
};

const WorkspacePage: React.FC = () => {
    const activeMachine = useSelector((state: { machine: { activeMachine: Machine | null } }) => state.machine.activeMachine);
    const Page = (activeMachine?.identifier === SnapmakerRayMachine.identifier ? LaserWorkspaceRay : Workspace) as React.ComponentType;
    return <Page />;
};

const RootLayout: React.FC = () => (
    <AppLayout>
        <TabShell>
            <Outlet />
        </TabShell>
        <ToastContainer
            position="top-center"
            autoClose={5000}
            hideProgressBar
            newestOnTop
            closeOnClick
            rtl={false}
            pauseOnFocusLoss
            draggable
            pauseOnHover
        />
    </AppLayout>
);

// errors reach the error boundary of App, as they did before the data router
const RethrowError: React.FC = () => {
    throw useRouteError();
};

const router = createHashRouter([
    {
        element: <RootLayout />,
        errorElement: <RethrowError />,
        children: [
            { index: true, element: <HomePage /> },
            { path: 'workspace/*', element: <WorkspacePage /> },
            { path: 'printing/*', element: <DocumentPage head="printing" page={PrintMainPage} /> },
            { path: 'laser/*', element: <DocumentPage head="laser" page={LaserMainPage} /> },
            { path: 'cnc/*', element: <DocumentPage head="cnc" page={CNCMainPage} /> },
            { path: 'settings/*', element: <Settings /> },
            { path: '*', element: <HomePage /> }
        ]
    }
]);
bindRouter(router);

interface AppState {
    hasError: boolean;
}


class App extends React.PureComponent<AppProps, AppState> {
    public static propTypes = {
        resetUserConfig: PropTypes.func.isRequired,
        machineInit: PropTypes.func.isRequired,
        functionsInit: PropTypes.func.isRequired,
        textInit: PropTypes.func.isRequired,
        appGlobalInit: PropTypes.func.isRequired,
        shouldCheckForUpdate: PropTypes.bool.isRequired,
        enableShortcut: PropTypes.bool.isRequired,
        updateMultipleEngine: PropTypes.func.isRequired,
        menuDisabledCount: PropTypes.number,

        workspaceInit: PropTypes.func.isRequired,
    };

    public state = { hasError: false };

    private shortcutHandler = {
        title: this.constructor.name,
        isActive: () => this.props.enableShortcut,
        // active: false,
        priority: ShortcutHandlerPriority.App,
        shortcuts: {
            // TODO: implement file menu actions
            [PREDEFINED_SHORTCUT_ACTIONS.OPEN]: () => {
                if (this.props.menuDisabledCount <= 0) {
                    UniApi.Event.emit('appbar-menu:open-file');
                }
            },
            [PREDEFINED_SHORTCUT_ACTIONS.SAVE]: () => {
                if (this.props.menuDisabledCount <= 0) {
                    UniApi.Event.emit('appbar-menu:save');
                }
            },
            [PREDEFINED_SHORTCUT_ACTIONS.SAVE_AS]: () => {
                if (this.props.menuDisabledCount <= 0) {
                    UniApi.Event.emit('appbar-menu:save-as-file');
                }
            },
            [PREDEFINED_SHORTCUT_ACTIONS.IMPORT]: () => {
                if (this.props.menuDisabledCount <= 0) {
                    UniApi.Event.emit('appbar-menu:import');
                }
            },
            [PREDEFINED_SHORTCUT_ACTIONS.EXPORT_MODELS]: () => {
                if (this.props.menuDisabledCount <= 0) {
                    UniApi.Event.emit('appbar-menu:export-model');
                }
            },
            [PREDEFINED_SHORTCUT_ACTIONS.EXPORT_GCODE]: () => {
                if (this.props.menuDisabledCount <= 0) {
                    UniApi.Event.emit('appbar-menu:export-gcode');
                }
            },
            // 4.17 tabs: File > Close Project (the menu accelerator does not reach a window without a native menu bar)
            'CLOSEPROJECT': {
                keys: ['mod+f4'],
                callback: () => {
                    if (this.props.menuDisabledCount <= 0) {
                        UniApi.Event.emit('appbar-menu:close-project');
                    }
                }
            },
            'RESETUSERCONFIG': { // reset user config, which equivalent to fully reinstallation
                keys: ['alt+shift+r'],
                callback: () => {
                    this.props.resetUserConfig();
                }
            },
            'LISTALLSHORTCUTS': {
                keys: ['mod+alt+k l'],
                callback: () => {
                    ShortcutManager.printList();
                }
            },
            'MULTIPLEENGINE': {
                keys: ['mod+alt+k e'],
                callback: () => {
                    this.props.updateMultipleEngine();
                }
            }
        }
    };

    public componentDidMount() {
        // disable select text on document
        document.onselectstart = () => {
            return false;
        };
        // init machine module
        // TODO: move init to proper page
        this.props.machineInit();
        this.props.workspaceInit();

        this.props.functionsInit();
        this.props.textInit();
        this.props.appGlobalInit();
        UniApi.Window.initWindow();
        // auto update
        setTimeout(() => {
            if (this.props.shouldCheckForUpdate) {
                UniApi.Update.checkForUpdate();
            }
        }, 200);

        ShortcutManager.register(this.shortcutHandler);
    }

    public static getDerivedStateFromError() {
        // Update state so the next render will show the fallback UI.
        return { hasError: true };
    }

    public componentDidCatch(error, errorInfo) {
        log.error('error', error, errorInfo);
        logErrorToGA(errorInfo);
    }

    public render() {
        if (this.state.hasError) {
            // You can render any custom fallback UI
            return <h1>Something went wrong. Please reload the app</h1>;
        }

        return <RouterProvider router={router} />;
    }
}

const mapStateToProps = (state) => {
    const machineInfo = state.machine;

    const { menuDisabledCount } = state.appbarMenu;
    let enableShortcut = state[window.location.hash.slice(2)]?.enableShortcut;
    enableShortcut = (typeof enableShortcut === 'undefined' ? true : enableShortcut);
    const { shouldCheckForUpdate } = machineInfo;

    return {
        enableShortcut,
        menuDisabledCount,
        shouldCheckForUpdate
    };
};

const mapDispatchToProps = (dispatch) => {
    return {
        resetUserConfig: () => dispatch(settingActions.resetUserConfig()),
        machineInit: () => dispatch(machineActions.init()),
        laserInit: () => dispatch(laserActions.init()),
        cncInit: () => dispatch(cncActions.init()),
        printingInit: () => dispatch(printingActions.init()),
        workspaceInit: () => dispatch(workspaceActions.init()),
        textInit: () => dispatch(textActions.init()),
        functionsInit: () => {
            dispatch(editorActions.initSelectedModelListener('laser'));
            dispatch(editorActions.initSelectedModelListener('cnc'));
        },
        appGlobalInit: () => dispatch(appGlobalActions.init()),
        updateMultipleEngine: () => dispatch(machineActions.updateMultipleEngine())
    };
};

export default connect(mapStateToProps, mapDispatchToProps)(App);
