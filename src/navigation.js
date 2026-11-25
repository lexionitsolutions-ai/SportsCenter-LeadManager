export const PRIMARY_PAGES=['dashboard','inquiries','followups','services','quotations'];
export const TOOL_PAGES=['services','deliveries','agent','staff','machines'];
export const HOME_PAGE='dashboard';
export function homeForRole(role){return role==='technician'?'services':role==='salesperson'?'followups':HOME_PAGE;}
export function primaryForRole(role){return role==='admin'?PRIMARY_PAGES:role==='salesperson'?['inquiries','followups']:['services'];}
export function toolsForRole(role){return role==='admin'?TOOL_PAGES:role==='salesperson'?[]:['services'];}
export function roleLabel(role){return role==='admin'?'Administrator':role==='salesperson'?'Salesperson':'Technician';}
