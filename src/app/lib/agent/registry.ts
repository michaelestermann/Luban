import type { CommandClass } from './policy';

export interface JSONSchema {
    type?: 'object' | 'string' | 'number' | 'integer' | 'boolean' | 'array';
    description?: string;
    properties?: Record<string, JSONSchema>;
    required?: string[];
    enum?: (string | number)[];
    minimum?: number;
    maximum?: number;
    items?: JSONSchema;
    default?: unknown;
}

export interface CommandContext {
    /** a batch or workflow already holds approval for these execute commands */
    approved?: boolean;
}

export interface CommandDef<P = Record<string, unknown>> {
    id: string;
    label: string;
    doc: string;
    cls: CommandClass;
    params: JSONSchema;
    handler: (params: P, ctx: CommandContext) => Promise<unknown>;
    /** throws when the command cannot run anyway, so the user is not asked to approve it */
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    precheck?: (params: P, state: any, before?: { id: string; params?: Record<string, unknown> }[]) => void;
    /**
     * execute commands: what the user approves under "Ask first" (machine, file, material, time, steps). `before`: the
     * steps of the same batch that run first (a connect or load the summary can name).
     */
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    approvalSummary?: (params: P, state: any, before?: { id: string; params?: Record<string, unknown> }[]) => string;
}

export interface CommandSummary {
    id: string;
    label: string;
    cls: CommandClass;
    doc: string;
    params: JSONSchema;
}

const typeOk = (schema: JSONSchema, value: unknown): boolean => {
    switch (schema.type) {
        case 'string': return typeof value === 'string';
        case 'number': return typeof value === 'number' && Number.isFinite(value);
        case 'integer': return Number.isInteger(value);
        case 'boolean': return typeof value === 'boolean';
        case 'array': return Array.isArray(value);
        case 'object': return !!value && typeof value === 'object' && !Array.isArray(value);
        default: return true;
    }
};

/** The first problem with `value` against `schema` (path-prefixed), or null. */
export function validateParams(schema: JSONSchema, value: unknown, at = 'params'): string | null {
    if (!typeOk(schema, value)) {
        return `${at}: expected ${schema.type}`;
    }
    if (schema.enum && !schema.enum.includes(value as string | number)) {
        return `${at}: must be one of ${schema.enum.join(', ')}`;
    }
    if (typeof value === 'number') {
        if (schema.minimum !== undefined && value < schema.minimum) {
            return `${at}: must be at least ${schema.minimum}`;
        }
        if (schema.maximum !== undefined && value > schema.maximum) {
            return `${at}: must be at most ${schema.maximum}`;
        }
    }
    if (schema.type === 'array' && schema.items) {
        for (let i = 0; i < (value as unknown[]).length; i++) {
            const error = validateParams(schema.items, (value as unknown[])[i], `${at}[${i}]`);
            if (error) {
                return error;
            }
        }
    }
    if (schema.type === 'object') {
        const obj = value as Record<string, unknown>;
        const properties = schema.properties || {};
        for (const key of schema.required || []) {
            if (obj[key] === undefined) {
                return `${at}.${key}: required`;
            }
        }
        // an object without properties takes any keys (a map such as { settingKey: value })
        for (const key of schema.properties ? Object.keys(obj) : []) {
            if (!properties[key]) {
                return `${at}.${key}: unknown parameter`;
            }
            if (obj[key] !== undefined) {
                const error = validateParams(properties[key], obj[key], `${at}.${key}`);
                if (error) {
                    return error;
                }
            }
        }
    }
    return null;
}

export class CommandRegistry {
    private commands = new Map<string, CommandDef>();

    public register<P>(def: CommandDef<P>): void {
        this.commands.set(def.id, def as unknown as CommandDef);
    }

    public get(id: string): CommandDef | undefined {
        return this.commands.get(id);
    }

    public summary(def: CommandDef): CommandSummary {
        return { id: def.id, label: def.label, cls: def.cls, doc: def.doc, params: def.params };
    }

    public find(query: string, limit = 5): CommandSummary[] {
        const words = String(query || '').toLowerCase().split(/[\s.,_]+/).filter(Boolean);
        const scored = [...this.commands.values()].map((def) => {
            const id = def.id.toLowerCase();
            const label = def.label.toLowerCase();
            const doc = def.doc.toLowerCase();
            const score = words.reduce((sum, w) => sum + (id.includes(w) ? 3 : 0) + (label.includes(w) ? 2 : 0) + (doc.includes(w) ? 1 : 0), 0);
            return { def, score };
        });
        return scored
            .filter(({ score }) => score > 0 || !words.length)
            .sort((a, b) => b.score - a.score || a.def.id.localeCompare(b.def.id))
            .slice(0, limit)
            .map(({ def }) => this.summary(def));
    }

    public async call(id: string, params: unknown = {}, ctx: CommandContext = {}): Promise<unknown> {
        const def = this.commands.get(id);
        if (!def) {
            throw new Error(`Unknown command "${id}". Use find_commands to look it up.`);
        }
        const error = validateParams(def.params, params ?? {});
        if (error) {
            throw new Error(`${id}: ${error}`);
        }
        return def.handler((params ?? {}) as Record<string, unknown>, ctx);
    }
}
