import { ConfigProvider } from 'antd';
import PropTypes from 'prop-types';
import React from 'react';

import antdTheme from './antd-theme';

// a number stretches select popups by min-width like antd 4: Luban's styles set their width to auto, so they are at least as wide as their select
const POPUP_MATCH_SELECT_WIDTH = 0;

const AntdProvider = ({ children }) => (
    <ConfigProvider button={{ autoInsertSpace: false }} popupMatchSelectWidth={POPUP_MATCH_SELECT_WIDTH} theme={antdTheme}>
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
