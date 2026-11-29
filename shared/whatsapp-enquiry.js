export function whatsappEnquiryCategory(request){
 const text=String(request.details?.customer_message||'').toLowerCase();
 if(request.details?.request_type==='sports_turf')return {reason:'Other',other_reason:'Sports Turf'};
 if(request.kind==='service')return {reason:'Other',other_reason:request.details?.request_type==='repair'?'Machinery service / repair':'AMC for machinery / gyms'};
 if(text.includes('home gym'))return {reason:'Home gym setup',other_reason:''};
 if(/school|college/.test(text))return {reason:'School equipment',other_reason:''};
 if(/sports equipment|cricket|badminton/.test(text))return {reason:'Sports equipment',other_reason:''};
 if(/gym setup|commercial gym|professional gym/.test(text))return {reason:'Professional gym setup',other_reason:''};
 if(request.kind==='quotation')return {reason:'Gym machinery',other_reason:''};
 return {reason:'Other',other_reason:request.kind==='meeting'?'Meeting request':request.kind==='callback'?'Callback request':'Sports-related query'};
}
export function isEnquiryRequirement(request){
 return ['quotation','service','general','meeting','callback'].includes(request?.kind)&&!!request.details?.customer_message?.trim()&&!/^(hi+|high|hel+o+|hey|ok|okay|thanks|thank you|[1-5])[!.\s]*$/i.test(request.details.customer_message.trim());
}
