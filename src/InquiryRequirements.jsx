import React from 'react';
import './inquiry-requirements.css';
export default function InquiryRequirements({inquiry,expanded=false}) {
 if(!inquiry.requirements)return null;
 return <details className="inquiry-requirements" open={expanded||undefined}><summary>WhatsApp requirements</summary><div><p className="requirement-origin">Saved from the customer's WhatsApp messages</p><p className="requirement-text">{inquiry.requirements}</p></div></details>;
}
