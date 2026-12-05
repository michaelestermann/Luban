export type AccessLevel = 'off' | 'edit' | 'execute';
export type ExecuteMode = 'ask' | 'auto';
export type CommandClass = 'read' | 'edit' | 'execute' | 'halt';

export interface AgentPolicy {
    level: AccessLevel;
    mode: ExecuteMode;
}

export interface AccessResult {
    allowed: boolean;
    needsApproval: boolean;
    reason?: string;
}

export const DEFAULT_POLICY: AgentPolicy = { level: 'off', mode: 'ask' };

export const OFF_MESSAGE = 'Luban AI access is off. Enable it in Luban → Preferences → AI.';
export const EXECUTE_MESSAGE = 'This command controls the machine. Luban AI access is set to Edit; set it to "Edit and execute" in Luban → Preferences → AI.';

export function checkAccess(level: AccessLevel | undefined, cls: CommandClass, mode: ExecuteMode | undefined): AccessResult {
    if (level !== 'edit' && level !== 'execute') {
        return { allowed: false, needsApproval: false, reason: OFF_MESSAGE };
    }
    if (cls === 'execute') {
        if (level !== 'execute') {
            return { allowed: false, needsApproval: false, reason: EXECUTE_MESSAGE };
        }
        return { allowed: true, needsApproval: mode !== 'auto' };
    }
    return { allowed: true, needsApproval: false };
}
