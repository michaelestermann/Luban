// every dispatch in Luban runs through the thunk middleware (store.js)
import 'redux';

declare module 'redux' {
    export interface Dispatch {
        <R>(thunk: (dispatch: Dispatch, getState: () => any) => R): R;
    }
}
