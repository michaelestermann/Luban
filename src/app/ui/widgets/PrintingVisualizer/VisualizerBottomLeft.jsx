import { Tooltip } from 'antd';
import classNames from 'classnames';
import PropTypes from 'prop-types';
import React from 'react';

import { HEAD_PRINTING } from '../../../constants';
import { logModelViewOperation } from '../../../lib/gaEvent';
import i18n from '../../../lib/i18n';
import SvgIcon from '../../components/SvgIcon';

import MachineSection from '../../layouts/tab-shell/MachineSection';
import ObjectListCardView from '../../views/PrintingObjectList/ObjectListCardView';
import styles from './styles.styl';


function VisualizerBottomLeft({ actions }) {
    return (
        <div className="margin-horizontal-8">
            <div className="margin-bottom-8">
                <ObjectListCardView />
            </div>
            {/* 4.17: the machine and its connection, below the object list (was in the project panel) */}
            <div className="margin-bottom-8">
                <MachineSection variant="card" />
            </div>
            {/* Camera control */}
            <div className="height-30">
                <Tooltip title={i18n._('key-Printing/View-Isometric')} arrow={{ pointAtCenter: true }}>
                    <SvgIcon
                        name="ViewIsometric"
                        size={24}
                        className={classNames(styles['view-switch'])}
                        onClick={actions.toTopFrontRight}
                    />
                </Tooltip>
                <Tooltip title={i18n._('key-Printing/View-Front')} arrow={{ pointAtCenter: true }}>
                    <SvgIcon
                        name="ViewFront"
                        size={24}
                        className={classNames(styles['view-switch'], 'margin-left-2')}
                        onClick={actions.toFront}
                    />
                </Tooltip>
                <Tooltip title={i18n._('key-Printing/View-Top')} arrow={{ pointAtCenter: true }}>
                    <SvgIcon
                        name="ViewTop"
                        size={24}
                        className={classNames(styles['view-switch'], 'margin-left-2')}
                        onClick={actions.toTop}
                    />
                </Tooltip>
                <Tooltip title={i18n._('key-Printing/View-Left')} arrow={{ pointAtCenter: true }}>
                    <SvgIcon
                        name="ViewLeft"
                        size={24}
                        className={classNames(styles['view-switch'], 'margin-left-2')}
                        onClick={actions.toLeft}
                    />
                </Tooltip>
                <Tooltip title={i18n._('key-Printing/View-Right')} arrow={{ pointAtCenter: true }}>
                    <SvgIcon
                        name="ViewRight"
                        size={24}
                        className={classNames(styles['view-switch'], 'margin-left-2')}
                        onClick={actions.toRight}
                    />
                </Tooltip>
                <div className="display-inline width-1 height-22 background-grey-1 margin-horizontal-4 margin-vertical-4" />
                <Tooltip title={i18n._('key-Printing/View-Auto Zoom')} arrow={{ pointAtCenter: true }}>
                    <SvgIcon
                        name="ScaleToFit"
                        size={24}
                        className={classNames(styles['view-switch'])}
                        onClick={() => {
                            logModelViewOperation(HEAD_PRINTING, 'fit_view_in');
                            actions.fitViewIn();
                        }}
                    />
                </Tooltip>
            </div>
        </div>
    );
}

VisualizerBottomLeft.propTypes = {
    actions: PropTypes.shape({
        toLeft: PropTypes.func.isRequired,
        toTop: PropTypes.func.isRequired,
        toTopFrontRight: PropTypes.func.isRequired,
        toRight: PropTypes.func.isRequired,
        toFront: PropTypes.func.isRequired,
        fitViewIn: PropTypes.func.isRequired
    })
};
export default React.memo(VisualizerBottomLeft);
