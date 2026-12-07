/* eslint-disable */

class ParameterContext {
    context;

    constructor() {
        this.context = {};

        this.usedProperties = new Set();
    }

    setContext(context) {
        this.context = context;
    }

    defineProperty(key, getter, setter) {
        const usedProperties = this.usedProperties;

        Object.defineProperties(this.context, {
            [key]: {
                get() {
                    usedProperties.add(key);
                    return getter();
                },
                set(value) {
                    setter(value);
                }
            }
        })
    }

    executeExpression(expression) {
        const context = this.context;

        this.usedProperties.clear();

        if (context) {
            // class code is strict, where `with` is a syntax error; a Function body is not
            // eslint-disable-next-line no-new-func
            return new Function('context', `with (context) { return ${expression}; }`)(context);
        } else {
            return '';
        }
    }

    /**
     * Get recently used properties.
     */
    getUsedProperties() {
        return Array.from(this.usedProperties);
    }
}

export default ParameterContext;
