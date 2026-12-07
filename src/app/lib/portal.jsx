import React from 'react';
import { renderDetached, unmountDetached } from './detached-root';

export default (Component, node = null) => new Promise((resolve) => {
    let defaultNode = null;

    if (!node) {
        defaultNode = document.createElement('div');
        defaultNode.setAttribute('data-portal', '');
        document && document.body && document.body.appendChild(defaultNode);
    }

    renderDetached(
        <Component
            onClose={() => {
                setTimeout(() => {
                    if (node) {
                        unmountDetached(node);
                    } else if (defaultNode) {
                        unmountDetached(defaultNode);
                        document && document.body && document.body.removeChild(defaultNode);
                        defaultNode = null;
                    }

                    resolve();
                }, 0);
            }}
        />,
        node || defaultNode
    );
});
