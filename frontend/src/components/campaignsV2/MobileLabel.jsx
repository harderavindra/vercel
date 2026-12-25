import React from "react";

// Field name shown above a value when a table is stacked as cards on phones (hidden from md up,
// where the table header row names the columns).
const MobileLabel = ({ children }) => <div className="md:hidden text-xs font-medium text-gray-500 mb-1">{children}</div>;

export default MobileLabel;
