import React from 'react';
import { toast as toastify, ToastContainer } from 'react-toastify/unstyled';
import type { Id, ToastContent, ToastOptions, UpdateOptions } from 'react-toastify/unstyled';

// react-toastify 11 renders the content without the body element of version 9, which Luban's toast styles are made for
const withBody = (content: ToastContent): ToastContent => (
    typeof content === 'function'
        ? (props): React.ReactElement => <div className="Toastify__toast-body">{content(props)}</div>
        : <div className="Toastify__toast-body">{content}</div>
);

const toast = Object.assign(
    (content: ToastContent, options?: ToastOptions): Id => toastify(withBody(content), options),
    toastify,
    {
        update: (id: Id, options: UpdateOptions = {}): void => toastify.update(
            id,
            options.render === undefined ? options : { ...options, render: withBody(options.render) }
        )
    }
);

export {
    ToastContainer,
    toast
};
