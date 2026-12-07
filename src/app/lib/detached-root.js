import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';

const roots = new WeakMap();

// renders synchronously, as ReactDOM.render did: callers use refs and the DOM right afterwards
export function renderDetached(element, container) {
    let root = roots.get(container);
    if (!root) {
        root = createRoot(container);
        roots.set(container, root);
    }
    flushSync(() => root.render(element));
}

export function unmountDetached(container) {
    const root = roots.get(container);
    if (root) {
        roots.delete(container);
        root.unmount();
    }
}
