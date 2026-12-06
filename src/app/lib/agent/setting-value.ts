export interface SettingLike {
    type?: string;
    options?: Record<string, unknown>;
    // eslint-disable-next-line camelcase
    minimum_value?: unknown;
    // eslint-disable-next-line camelcase
    maximum_value?: unknown;
    // eslint-disable-next-line camelcase
    default_value?: unknown;
}

/** `value` as the setting stores it, or an error message (type, option list, numeric limits). */
export function checkSettingValue(key: string, setting: SettingLike | undefined, value: unknown): { value?: unknown; error?: string } {
    if (!setting) {
        return { error: `${key}: no such setting` };
    }
    const type = setting.type || typeof setting.default_value;
    if (type === 'bool' || type === 'boolean') {
        return typeof value === 'boolean' ? { value } : { error: `${key}: expected true or false` };
    }
    if (type === 'enum' || setting.options) {
        const options = Object.keys(setting.options || {});
        return options.includes(String(value)) ? { value: String(value) } : { error: `${key}: must be one of ${options.join(', ')}` };
    }
    if (type === 'float' || type === 'int' || type === 'number') {
        const n = Number(value);
        if (typeof value === 'boolean' || value === '' || !Number.isFinite(n)) {
            return { error: `${key}: expected a number` };
        }
        if (type === 'int' && !Number.isInteger(n)) {
            return { error: `${key}: expected a whole number` };
        }
        const min = Number(setting.minimum_value);
        const max = Number(setting.maximum_value);
        if (setting.minimum_value !== undefined && Number.isFinite(min) && n < min) {
            return { error: `${key}: must be at least ${min}` };
        }
        if (setting.maximum_value !== undefined && Number.isFinite(max) && n > max) {
            return { error: `${key}: must be at most ${max}` };
        }
        return { value: n };
    }
    return { value };
}
