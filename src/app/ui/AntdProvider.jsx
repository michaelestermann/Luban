import { ConfigProvider } from 'antd';
import PropTypes from 'prop-types';
import React from 'react';

import antdTheme from './antd-theme';

const AntdProvider = ({ children }) => (
    <ConfigProvider button={{ autoInsertSpace: false }} theme={antdTheme}>
        {children}
    </ConfigProvider>
);

AntdProvider.propTypes = {
    children: PropTypes.node,
};

// message, notification and Modal.confirm render outside the app tree
ConfigProvider.config({
    holderRender: (children) => <AntdProvider>{children}</AntdProvider>,
});

export default AntdProvider;
