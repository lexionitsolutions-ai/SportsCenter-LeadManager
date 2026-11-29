export const PRIMARY_PAGES=['dashboard','inquiries','sales','services'];
export const TOOL_PAGES=['followups','quotations','deliveries','agent','staff','machines'];
export const HOME_PAGE='inquiries';
export function homeForRole(role){return role==='technician'?'services':HOME_PAGE;}
export function primaryForRole(role){return role==='admin'?PRIMARY_PAGES:role==='salesperson'?['inquiries','sales']:['services'];}
export function toolsForRole(role){return role==='admin'?TOOL_PAGES:role==='salesperson'?['followups']:['services'];}
export function roleLabel(role){return role==='admin'?'Administrator':role==='salesperson'?'Salesperson':'Technician';}
