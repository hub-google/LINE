// Session-based queues expire at their configured Taipei end time. Ordinary queues retain their cross-day behavior.
function queueDay(now=Date.now()){return new Date(now+8*3600000).toISOString().slice(0,10)}
function sessionEnd(session){const time=String(session?.end||"");return Date.parse(session?.date+"T"+(/^\d{2}:\d{2}$/.test(time)?time+":00":time)+"+08:00")}
export function staffSessionCurrent(session,now=Date.now()){return !!session?.active&&session.date===queueDay(now)&&Number.isFinite(sessionEnd(session))&&now<sessionEnd(session)}
export function staffTicketCurrent(ticket,sessions,unitMode=false,now=Date.now()){if(ticket.deleted_at)return false;if(!ticket.service_session_id&&!unitMode)return true;if(ticket.day!==queueDay(now))return false;if(!ticket.service_session_id)return true;return staffSessionCurrent(sessions.find(s=>s.id===ticket.service_session_id),now)}
export function staffQueueRefreshAt(sessions,now=Date.now()){const midnight=Date.parse(queueDay(now)+"T00:00:00+08:00")+86400000;return Math.min(midnight,...sessions.filter(s=>staffSessionCurrent(s,now)).map(sessionEnd))}
