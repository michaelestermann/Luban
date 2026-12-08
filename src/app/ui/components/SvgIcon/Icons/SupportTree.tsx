import React from 'react';

type SvgIconProps = {
    color?: string;
    disabled?: boolean;
    size?: string | number;
};

const SupportTree: React.FC<SvgIconProps> = (props) => {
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
            <path
                transform="translate(0 -2.5)"
                fillRule="evenodd"
                clipRule="evenodd"
                d="M17.14 11.421a1.44 1.44 0 00-.214-2.036l-4.718-3.78a1.44 1.44 0 00-2.014.212l-3.815 4.66a1.44 1.44 0 00.214 2.037l4.718 3.78a1.44 1.44 0 002.014-.212l3.815-4.66zm.537-2.972a2.64 2.64 0 01.392 3.732l-3.815 4.661a2.64 2.64 0 01-3.694.388l-4.718-3.78a2.64 2.64 0 01-.392-3.732l3.815-4.661a2.64 2.64 0 013.694-.388l4.718 3.78z"
            />
            <path
                fillRule="evenodd"
                clipRule="evenodd"
                d="M3.4 20.351a.6.6 0 01.6-.6h16a.6.6 0 110 1.2H4a.6.6 0 01-.6-.6z"
            />
            <path
                d="M12 20.2v-2.6l-2.8-1.6v-2.4M12 17.6l3-1.6v-2.8"
                fill="none"
                stroke={actualColor}
                strokeWidth="1.2"
                strokeLinecap="round"
                strokeLinejoin="round"
            />
        </svg>
    );
};

export default SupportTree;
