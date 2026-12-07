import classNames from 'classnames';
import React from 'react';
import PropTypes from 'prop-types';

import styles from './widgets.styl';

interface WidgetListProps {
    className: string;
    children: Array<React.ReactNode>;
}

const WidgetList: React.FC<WidgetListProps> = (props) => {
    const { children, className = '' } = props;

    return (
        <div className={classNames(className, styles.widgets)}>
            {children}
        </div>
    );
};

WidgetList.propTypes = {
    className: PropTypes.string,
    children: PropTypes.array.isRequired
};


export default WidgetList;
