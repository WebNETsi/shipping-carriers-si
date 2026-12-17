import React from 'react';

type ShippingPanelProps = {
    /** Extra class on the root element. */
    className?: string;
    /** false drops the built-in stylesheet. */
    styles?: boolean;
};
declare function ShippingPanel({ className, styles }?: ShippingPanelProps): React.JSX.Element | null;

export { ShippingPanel, type ShippingPanelProps, ShippingPanel as default };
