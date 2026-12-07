import React from 'react';
import classNames from 'classnames';
import { Dropdown as AntDropdown } from 'antd';
import type { DropdownProps } from 'antd';

import '../../../styles/global.styl';
import './styles.styl';

const Dropdown: React.FC<DropdownProps> = (props) => {
    const { className, placement = 'bottom', ...rest } = props;

    return (
        <div className={className}>
            <AntDropdown
                classNames={{ root: classNames('border-radius-8', 'border-default-black-5') }}
                {...rest}
                placement={placement}
            >
                {props.children}
            </AntDropdown>
        </div>
    );
};

export default Dropdown;
