import { Radio } from 'antd';
import React, { useEffect, useState } from 'react';

import { getAgentPolicy, setAgentPolicy } from '../../../../../lib/agent/host';
import type { AccessLevel, AgentPolicy, ExecuteMode } from '../../../../../lib/agent/policy';
import i18n from '../../../../../lib/i18n';
import SvgIcon from '../../../../components/SvgIcon';
import styles from '../form.styl';

interface McpCommand {
    command: string;
    args: string[];
    env: Record<string, string>;
}

const configSnippet = (cmd: McpCommand | null) => (cmd ? JSON.stringify({ mcpServers: { luban: cmd } }, null, 2) : '');

/** Preferences → AI: what AI clients (through luban-mcp) may do in Luban. Changes apply at once. */
const AiAccess: React.FC = () => {
    const [policy, setPolicy] = useState<AgentPolicy>(getAgentPolicy());
    const [mcpCommand, setMcpCommand] = useState<McpCommand | null>(null);

    useEffect(() => {
        const { ipcRenderer } = window.require('electron');
        ipcRenderer.invoke('agent:mcp-command').then(setMcpCommand).catch(() => setMcpCommand(null));
    }, []);

    const update = (next: Partial<AgentPolicy>) => setPolicy(setAgentPolicy(next));

    return (
        <div className={styles['form-container']}>
            <div className="border-bottom-normal padding-bottom-4">
                <SvgIcon name="TitleSetting" type={['static']} />
                <span className="margin-left-4">{i18n._('key-App/Settings/AiAccess-AI Access')}</span>
            </div>
            <div className="margin-top-16">{i18n._('key-App/Settings/AiAccess-What AI assistants connected through MCP may do in Luban.')}</div>
            <Radio.Group
                className="margin-top-8"
                value={policy.level}
                onChange={(e) => update({ level: e.target.value as AccessLevel })}
            >
                <div><Radio value="off">{i18n._('key-App/Settings/AiAccess-Off')}</Radio></div>
                <div className="margin-top-4">
                    <Radio value="edit">{i18n._('key-App/Settings/AiAccess-Edit: load, place, choose materials, slice and export; read the machine status')}</Radio>
                </div>
                <div className="margin-top-4">
                    <Radio value="execute">{i18n._('key-App/Settings/AiAccess-Edit and execute: also connect to the machine and start, pause and stop jobs')}</Radio>
                </div>
            </Radio.Group>
            {policy.level === 'execute' && (
                <Radio.Group
                    className="margin-top-8 margin-left-24"
                    value={policy.mode}
                    onChange={(e) => update({ mode: e.target.value as ExecuteMode })}
                >
                    <div><Radio value="ask">{i18n._('key-App/Settings/AiAccess-Ask me before each job')}</Radio></div>
                    <div className="margin-top-4"><Radio value="auto">{i18n._('key-App/Settings/AiAccess-Just do it')}</Radio></div>
                </Radio.Group>
            )}
            <div className="margin-top-16">{i18n._('key-App/Settings/AiAccess-Add Luban to your AI client (e.g. Claude) as an MCP server:')}</div>
            <pre className="margin-top-8 padding-8 background-grey-3 border-radius-4" style={{ whiteSpace: 'pre-wrap', userSelect: 'text' }}>
                {configSnippet(mcpCommand)}
            </pre>
        </div>
    );
};

export default AiAccess;
