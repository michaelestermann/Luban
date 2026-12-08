import React from 'react';

type SvgIconProps = {
    color?: string;
    disabled?: boolean;
    size?: string | number;
};

const MainToolbarStopPoints: React.FC<SvgIconProps> = (props) => {
    const { color, size, disabled, ...otherProps } = props;

    const actualColor = color || (disabled ? '#E7E8E9' : '#676869');

    return (
        <svg
            xmlns="http://www.w3.org/2000/svg"
            width={size}
            height={size}
            viewBox="0 0 24 24"
            fill={actualColor}
            {...otherProps}
        >
            <path fillRule="evenodd" clipRule="evenodd" d="M5 4.2A1.2 1.2 0 016.2 3h3.6A1.2 1.2 0 0111 4.2v15.6A1.2 1.2 0 019.8 21H6.2A1.2 1.2 0 015 19.8V4.2zm1.6.4v14.8h2.8V4.6H6.6z" />
            <path fillRule="evenodd" clipRule="evenodd" d="M13 4.2A1.2 1.2 0 0114.2 3h3.6A1.2 1.2 0 0119 4.2v15.6a1.2 1.2 0 01-1.2 1.2h-3.6a1.2 1.2 0 01-1.2-1.2V4.2zm1.6.4v14.8h2.8V4.6h-2.8z" />
        </svg>
    );
};

export default MainToolbarStopPoints;
