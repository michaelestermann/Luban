import classNames from 'classnames';
import _ from 'lodash';
import React, { PureComponent } from 'react';
import PropTypes from 'prop-types';
import Modal from '../Modal';

const defaultOrder = [
    'cancel',
    'confirm'
];

const ConfirmButton = React.memo(({ btnStyle = 'primary', text = 'OK', onClick, className }) => (
    <button
        key="confirm"
        type="button"
        className={classNames(
            'btn',
            `btn-${btnStyle}`,
            className
        )}
        style={{ minWidth: 80 }}
        onClick={onClick}
    >
        {text}
    </button>
));
ConfirmButton.propTypes = {
    btnStyle: PropTypes.string,
    className: PropTypes.string,
    text: PropTypes.string,
    onClick: PropTypes.func
};

// isDefault: Enter cancels and Cancel has the focus (a question a stray key press must not answer with yes)
const CancelButton = React.memo(({ btnStyle = 'default', text = 'Cancel', onClick, className, isDefault = false }) => (
    <button
        key="cancel"
        type="button"
        data-modal-default={isDefault ? '' : undefined}
        className={classNames(
            'btn',
            `btn-${btnStyle}`,
            className
        )}
        style={{ minWidth: 80 }}
        onClick={onClick}
    >
        {text}
    </button>
));
CancelButton.propTypes = {
    btnStyle: PropTypes.string,
    className: PropTypes.string,
    text: PropTypes.string,
    onClick: PropTypes.func,
    isDefault: PropTypes.bool
};

class Confirm extends PureComponent {
    static propTypes = {
        className: PropTypes.string,
        style: PropTypes.object,
        show: PropTypes.bool,
        title: PropTypes.node,
        body: PropTypes.node,
        order: PropTypes.array,
        btnConfirm: PropTypes.shape({
            style: PropTypes.oneOf([
                'default',
                'primary',
                'info',
                'warning',
                'danger',
                'link'
            ]),
            text: PropTypes.node,
            onClick: PropTypes.func
        }),
        btnCancel: PropTypes.shape({
            style: PropTypes.oneOf([
                'default',
                'primary',
                'info',
                'warning',
                'danger',
                'link'
            ]),
            text: PropTypes.node,
            onClick: PropTypes.func
        })
    };

    static defaultProps = {
        show: true,
        order: defaultOrder
    };

    render() {
        const {
            className,
            style,
            show,
            title,
            body,
            btnConfirm = {},
            btnCancel = {}
        } = this.props;
        const buttons = _(this.props.order)
            .union(defaultOrder)
            .uniq()
            .map((button, index) => {
                // a gap between the buttons
                const gapClass = index > 0 ? 'margin-left-8' : undefined;
                return {
                    'confirm': <ConfirmButton key="confirm" {...btnConfirm} className={gapClass} />,
                    'cancel': <CancelButton key="cancel" {...btnCancel} className={gapClass} />
                }[button];
            })
            .value();

        return (
            <Modal
                className={className}
                style={style}
                onClose={btnCancel.onClick}
                show={show}
            >
                {title && (
                    <Modal.Header>
                        {/* <Modal.Title> */}
                        {title}
                        {/* </Modal.Title> */}
                    </Modal.Header>
                )}
                <Modal.Body>
                    {body}
                </Modal.Body>
                <Modal.Footer>
                    {buttons}
                </Modal.Footer>
            </Modal>
        );
    }
}

export default Confirm;
