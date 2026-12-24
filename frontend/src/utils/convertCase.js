export const snakeToCapitalCase = (value) => {
   if (typeof value !== 'string') return '';
   return value
     .split('_')
     .map(word => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
     .join(' ');
 };
// Display names for roles whose label differs from the stored role value (the value itself never changes)
const ROLE_DISPLAY = { marketing_manager: 'Marketing Services' };

/** A role as shown to users: 'marketing_manager' → 'Marketing Services', others → 'Zonal Marketing Manager' etc. */
export const roleLabel = (role) => ROLE_DISPLAY[role] || snakeToCapitalCase(role);
