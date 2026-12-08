import fs from 'fs';
import path from 'path';

import {
    ERR_BAD_REQUEST,
    ERR_INTERNAL_SERVER_ERROR
} from '../../constants';
import DataStorage from '../../DataStorage';
import logger from '../../lib/logger';
import { applyStopPoints } from '../../lib/stop-points';
import { textSerialChannel } from '../machine/channels/TextSerialChannel';


export const set = (req, res) => {
    const { port, uploadName } = req.body;

    if (!port) {
        res.status(ERR_BAD_REQUEST).send({
            msg: 'No port specified'
        });
        return;
    }
    const gcodeFilepath = `${DataStorage.tmpDir}/${uploadName}`;
    const gcode = fs.readFileSync(gcodeFilepath, 'utf8');

    if (!gcode) {
        res.status(ERR_BAD_REQUEST).send({
            msg: 'Empty G-code'
        });
        return;
    }

    const controller = textSerialChannel.getController();
    if (!controller) {
        /*
        res.status(ERR_BAD_REQUEST).send({
            msg: 'Controller not found'
        });
        */
        res.send({
            msg: 'Controller not found'
        });
        return;
    }

    // Load G-code
    controller.command(null, 'gcode:load', uploadName, gcode, (err) => {
        if (err) {
            res.status(ERR_INTERNAL_SERVER_ERROR).send({
                msg: `Failed to load G-code: ${err}`
            });
            return;
        }

        res.end();
    });
};

export const get = (req, res) => {
    // const port = req.query.port;
    const { port } = req.query;

    if (!port) {
        res.status(ERR_BAD_REQUEST).send({
            msg: 'No port specified'
        });
        return;
    }

    const controller = textSerialChannel.getController();
    if (!controller) {
        /*
        res.status(ERR_BAD_REQUEST).send({
            msg: 'Controller not found'
        });
        */
        res.send({
            msg: 'Controller not found'
        });
        return;
    }

    const { sender } = controller;

    res.send({
        ...sender.toJSON(),
        data: sender.state.gcode
    });
};

export const download = (req, res) => {
    // const port = req.query.port;
    const { port } = req.query;

    if (!port) {
        res.status(ERR_BAD_REQUEST).send({
            msg: 'No port specified'
        });
        return;
    }

    const controller = textSerialChannel.getController();
    if (!controller) {
        /*
        res.status(ERR_BAD_REQUEST).send({
            msg: 'Controller not found'
        });
        */
        return;
    }

    const { sender } = controller;

    const filename = sender.state.name || 'noname.txt';
    const content = sender.state.gcode || '';
    res.setHeader('Content-Disposition', `attachment; filename=${encodeURIComponent(filename)}`);
    res.setHeader('Connection', 'close');

    res.write(content);
    res.end();
};

const log = logger('api:gcode');

/**
 * Writes the stop points of the print into its sliced G-code, see lib/stop-points.
 */
export const setStopPoints = async (req, res) => {
    const { gcodeFilename, stopPoints } = req.body;
    if (!gcodeFilename || path.basename(gcodeFilename) !== gcodeFilename || !Array.isArray(stopPoints)) {
        res.status(ERR_BAD_REQUEST).send({ msg: 'Invalid stop points request' });
        return;
    }
    const gcodeFile = `${DataStorage.tmpDir}/${gcodeFilename}`;
    if (!fs.existsSync(gcodeFile)) {
        res.status(ERR_BAD_REQUEST).send({ msg: 'G-code file not found' });
        return;
    }
    try {
        const valid = stopPoints
            .filter((stopPoint) => Number.isFinite(stopPoint?.height))
            .map((stopPoint) => ({ height: stopPoint.height, note: String(stopPoint.note || '') }));
        res.send(await applyStopPoints(gcodeFile, valid));
    } catch (e) {
        log.error(e);
        res.status(ERR_INTERNAL_SERVER_ERROR).send({ msg: 'Failed to write the stop points' });
    }
};
