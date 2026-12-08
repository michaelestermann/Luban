// the look of antd 4, which Luban's styles were made for (antd's own v4 theme, @ant-design/compatible)
const antdTheme = {
    token: {
        borderRadius: 2,
        colorPrimary: '#1890ff',
        wireframe: true,
        colorText: 'rgba(0, 0, 0, 0.85)',
        colorTextSecondary: 'rgba(0, 0, 0, 0.45)',
        colorTextTertiary: 'rgba(0, 0, 0, 0.45)',
        colorTextQuaternary: 'rgba(0, 0, 0, 0.25)',
        colorBorder: '#d9d9d9',
        colorBorderSecondary: '#f0f0f0',
    },
    components: {
        Tooltip: {
            colorBgSpotlight: 'rgba(0, 0, 0, 0.75)',
        },
        Menu: {
            itemBorderRadius: 0,
            subMenuItemBorderRadius: 0,
            itemHoverColor: '#1890ff',
            itemSelectedColor: '#1890ff',
            itemSelectedBg: '#e6f7ff',
            activeBarWidth: 3,
            itemMarginInline: 0,
            itemHoverBg: 'transparent',
        },
    },
};

export default antdTheme;
