export function monthlyAmcVisits(gyms,visits,date) {
  const month=date.slice(0,7),start=`${month}-01`;
  return gyms.filter(g=>g.amc_renewal&&g.amc_renewal>=date&&(!g.created_at||g.created_at.slice(0,10)<=date)).map(gym=>{
    const completed=visits.filter(v=>v.gym_id===gym.id&&v.coverage==='AMC'&&v.visit_date>=start&&v.visit_date<=date).sort((a,b)=>b.visit_date.localeCompare(a.visit_date));
    return {gym,visit:completed[0]||null,count:completed.length};
  });
}
