import { WorkflowStatus } from '@snapmaker/luban-platform';
import React, { useEffect, useRef } from 'react';
import { useSelector } from 'react-redux';

import i18n from '../../../lib/i18n';
import modal from '../../../lib/modal';
import type { RootState } from '../../../flux/index.def';

interface JobStopPoint {
    height: number;
    note: string;
}

const EPSILON = 1e-2;

/**
 * The printer has no screen text for a pause, so Luban shows the note of a stop point when the print it sent pauses there:
 * the highest stop point not shown yet that the nozzle has reached (parking at the pause only raises it).
 */
const StopPointNotifier: React.FC = () => {
    const status = useSelector((state: RootState) => state.workspace?.workflowStatus) as string;
    const gcodeFile = useSelector((state: RootState) => state.workspace?.gcodeFile) as { uploadName?: string, stopPoints?: JobStopPoint[] };
    const z = useSelector((state: RootState) => state.workspace?.workPosition?.z);
    const shown = useRef(new Set<number>());

    useEffect(() => {
        shown.current = new Set();
    }, [gcodeFile?.uploadName]);

    useEffect(() => {
        if (status === WorkflowStatus.Idle || status === WorkflowStatus.Completed || status === WorkflowStatus.Stopped) {
            shown.current = new Set();
        }
        const stopPoints = gcodeFile?.stopPoints || [];
        const nozzle = Number(z);
        if (status !== WorkflowStatus.Paused || !stopPoints.length || !Number.isFinite(nozzle)) {
            return;
        }
        const reached = stopPoints
            .map((stopPoint, i) => ({ ...stopPoint, index: i + 1 }))
            .filter((stopPoint) => stopPoint.height <= nozzle + EPSILON && !shown.current.has(stopPoint.height));
        const stopPoint = reached[reached.length - 1];
        if (!stopPoint) {
            return;
        }
        reached.forEach(({ height }) => shown.current.add(height));
        modal({
            title: i18n._('key-Printing/StopPoints-Stop point {{index}} · {{height}} mm', { index: stopPoint.index, height: stopPoint.height.toFixed(2) }),
            body: (
                <div>
                    {stopPoint.note && <p className="font-weight-bold">{stopPoint.note}</p>}
                    <p>{i18n._('key-Printing/StopPoints-The print is paused. Resume it in the Workspace when you are done.')}</p>
                </div>
            ),
            isConfirm: true,
        });
        // z is read when the status changes, not followed
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [status, gcodeFile]);

    return null;
};

export default StopPointNotifier;
