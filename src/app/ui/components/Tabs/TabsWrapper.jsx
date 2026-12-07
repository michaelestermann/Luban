// import { Checkbox } from 'antd';
import React, { PureComponent } from 'react';
import PropTypes from 'prop-types';
import classNames from 'classnames';
import { Tabs } from 'antd';

import styles from './styles.styl';

class TabsWrapper extends PureComponent {
    static propTypes = {
        className: PropTypes.string,
        activeKey: PropTypes.string.isRequired,
        options: PropTypes.array.isRequired
    };

    render() {
        const { className = '', options, activeKey, ...rest } = this.props;
        return (
            <div className={classNames(className)}>
                <Tabs
                    {...rest}
                    activeKey={activeKey}
                    className={classNames(styles.tabs)}
                    items={options.map((option) => ({ key: option.key, label: option.tab }))}
                />
            </div>
        );
    }
}

export default TabsWrapper;
