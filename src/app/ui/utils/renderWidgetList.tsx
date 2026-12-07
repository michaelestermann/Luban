import classNames from 'classnames';
import React from 'react';

import Widget from '../layouts/Widget';
import WidgetList from '../views/WidgetList';

const getWidgetByName = (name, allWidgets) => {
    const foundWidget = allWidgets[name];
    if (!foundWidget) {
        throw new Error(`Unknown Widget ${name}`);
    }
    return foundWidget;
};


export default function renderWidgetList(
    tab: string,
    container: string,
    widgetIds: string[],
    Widgets,
    listActions,
    widgetProps,
    controlActions = null,
): React.ReactElement {
    return (
        <div
            className={classNames(
                'scroll-bar-none',
                'overflow-y-auto',
                'widget-list-intro',
            )}
            style={{
                height: 'auto'
            }}
        >
            <WidgetList className="widget-list-intro">
                {
                    widgetIds.map(widgetId => (
                        <Widget
                            widgetId={widgetId}
                            key={widgetId}
                            component={getWidgetByName(widgetId, Widgets)}
                            widgetProps={widgetProps}
                            controlActions={controlActions}
                        />
                    ))
                }
            </WidgetList>
        </div>
    );
}
