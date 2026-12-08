import React, { PureComponent } from 'react';
import PropTypes from 'prop-types';
import classNames from 'classnames';
import { Input } from 'antd';

import styles from './styles.styl';

class TextInput extends PureComponent {
    static propTypes = {
        className: PropTypes.string,
        size: PropTypes.string
    };

    root = React.createRef();

    // the element antd's tooltips and popovers find their target by (React 19 has no findDOMNode)
    get nativeElement() {
        return this.root.current;
    }

    render() {
        const { className = '', size = 'middle', ...rest } = this.props;

        return (
            <span
                ref={this.root}
                style={{ width: size }}
                className={classNames('display-inline', styles[size], className)}
            >
                <Input
                    {...rest}
                    type="text"
                    className={classNames(styles.input)}
                />
            </span>
        );
    }
}

export default TextInput;
