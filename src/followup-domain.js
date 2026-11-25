import {validateFollowup,isClosed,today} from './domain.js';
export const CALL_OUTCOMES=['Connected','Call not received','Busy','Switched off','Unreachable','Callback requested','Wrong number','Other'];
export function validateFollowupEntry(input,date=today()){
 const fields=validateFollowup(input),call_outcome=input.call_outcome,next_action=String(input.next_action||'').trim();
 if(!CALL_OUTCOMES.includes(call_outcome))throw Error('Choose a call outcome.');
 if(!isClosed(fields.status)&&fields.follow_up<date)throw Error('Choose today or a future follow-up date.');
 if((['Connected','Callback requested','Other'].includes(call_outcome)||isClosed(fields.status))&&!fields.notes)throw Error('Record what the customer said.');
 if(next_action.length>500)throw Error('Keep the next action within 500 characters.');
 return {...fields,call_outcome,next_action:isClosed(fields.status)?'':next_action};
}
