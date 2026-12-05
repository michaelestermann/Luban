import { HEAD_CNC, HEAD_LASER } from '../constants';
import { toHump } from '../../shared/lib/utils';

interface ToolDefinitionLike {
    definitionId: string;
    name: string;
    // eslint-disable-next-line camelcase
    settings: Record<string, { default_value: unknown }>;
}

interface ToolPathLike {
    gcodeConfig?: Record<string, unknown>;
    toolParams?: Record<string, unknown>;
    [key: string]: unknown;
}

/**
 * The toolpath with the settings of a tool preset (laser material preset, CNC tool) as its G-code config, as the
 * toolpath dialog saves it.
 */
export function applyToolDefinition<T extends ToolPathLike>(headType: string, toolPath: T, definition: ToolDefinitionLike | null): T {
    const toolParams: Record<string, unknown> = {};
    const gcodeConfig: Record<string, unknown> = { ...toolPath.gcodeConfig };
    if (definition) {
        toolParams.definitionId = definition.definitionId;
        toolParams.definitionName = definition.name;
        if (headType === HEAD_CNC) {
            toolParams.toolDiameter = definition.settings.diameter.default_value;
            toolParams.toolAngle = definition.settings.angle.default_value;
            toolParams.toolShaftDiameter = definition.settings.shaft_diameter.default_value;
            for (const key of Object.keys(definition.settings)) {
                if (!['diameter', 'angle', 'shaft_diameter'].includes(key)) {
                    gcodeConfig[toHump(key)] = definition.settings[key].default_value;
                }
            }
        }
        if (headType === HEAD_LASER) {
            for (const key of Object.keys(definition.settings)) {
                gcodeConfig[toHump(key)] = definition.settings[key].default_value;
            }
            if (gcodeConfig.pathType === 'fill') {
                gcodeConfig.multiPassEnabled = false;
                gcodeConfig.multiPasses = 1;
            } else {
                gcodeConfig.multiPassEnabled = true;
            }
        }
    }
    return { ...toolPath, gcodeConfig, toolParams };
}
