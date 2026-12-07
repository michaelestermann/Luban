import React from 'react';
import { createPath, useLocation } from 'react-router';
import type { DataRouter, Location, To } from 'react-router';

type HistoryTarget = string | (Exclude<To, string> & { state?: unknown });
type LocationListener = (location: Location) => void;

export interface AppHistory {
    readonly location: Location;
    push: (to: HistoryTarget, state?: unknown) => void;
    replace: (to?: HistoryTarget, state?: unknown) => void;
    goBack: () => void;
    listen: (listener: LocationListener) => () => void;
}

let router: DataRouter | null = null;
const listeners = new Set<LocationListener>();

function notify(location: Location) {
    listeners.forEach((listener) => listener(location));
}

export function bindRouter(dataRouter: DataRouter): void {
    router = dataRouter;
    let last = dataRouter.state.location;
    dataRouter.subscribe(({ location }) => {
        if (location !== last) {
            last = location;
            notify(location);
        }
    });
}

function split(to: HistoryTarget | undefined, state: unknown): [To, unknown] {
    if (to === undefined) {
        return [router.state.location.pathname, state];
    }
    if (typeof to === 'string') {
        return [to, state];
    }
    const { state: targetState, ...path } = to;
    return [path, targetState ?? state];
}

// the navigation API of react-router 5 that Luban's actions are written against, over the data router
export const appHistory: AppHistory = {
    get location() {
        return router.state.location;
    },
    push(to, state) {
        const [path, pathState] = split(to, state);
        const current = router.state.location;
        // a hash history never pushed the path it was on: the page did not get the new state
        if (createPath(typeof path === 'string' ? { pathname: path } : path) === createPath({ pathname: current.pathname, search: current.search, hash: current.hash })) {
            notify(current);
            return;
        }
        router.navigate(path, { state: pathState });
    },
    replace(to, state) {
        const [path, pathState] = split(to, state);
        router.navigate(path, { state: pathState, replace: true });
    },
    goBack() {
        router.navigate(-1);
    },
    listen(listener) {
        listeners.add(listener);
        return () => {
            listeners.delete(listener);
        };
    }
};

export function useHistory(): AppHistory {
    return appHistory;
}

export function withRouter<P>(Component: React.ComponentType<P>) {
    function WithRouter(props: Omit<P, 'history' | 'location'>) {
        const location = useLocation();
        return <Component {...(props as P)} history={appHistory} location={location} />;
    }
    WithRouter.displayName = `withRouter(${Component.displayName || Component.name})`;
    return WithRouter;
}
