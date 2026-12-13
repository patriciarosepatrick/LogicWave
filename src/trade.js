import {check, id, now, number, string} from './domain.js';

export const exchangeClosed = item => ['Completed','Cancelled','Rejected'].includes(item.status);
export const hasReservation = status => ['Agreed','In Progress','Awaiting Delivery Confirmation','Exchange Confirmed'].includes(status);
const isParticipant = (item,user) => item && [item.supplier,item.consumer].includes(user.id);
const sameScope = (item,user) => Boolean(item.demo)===Boolean(user.demo);
const canSupply = user => ['supplier','both'].includes(user.role);
const canConsume = user => ['consumer','both'].includes(user.role);

export function normalizeExchange(item) {
  const statuses = { 'Request Sent':'Negotiation', Accepted:'Negotiation', 'Exchange Confirmed':'Agreed',
    'In Progress':'Agreed', 'Awaiting Delivery Confirmation':'Agreed', Rejected:'Cancelled' };
  const status=Object.hasOwn(statuses,item.status)?statuses[item.status]:item.status;
  if (item.version && status===item.status) return item;
  return {...item,status,version:item.version||1,approvals:item.approvals||[],
    terms:item.terms||{kg:item.kg,price:item.price,quality:'',transport:'',other:''}};
}

export function inquiryRecipient(user,target) {
  check(user.role!=='admin' && target && target.id!==user.id && target.role!=='admin' && sameScope(target,user),
    'Receiving industry not found.',404);
  return target;
}
export async function listInquiries(db,users) {
  const existing = await db.list('inquiries');
  const present = new Set(existing.map(item=>item.id));
  const profiles = new Map(users.map(user=>[user.id,user]));
  for (const legacy of await db.list('connections')) {
    if (present.has(legacy.id)) continue;
    const sender = profiles.get(legacy.consumer);
    if (!sender) continue;
    const [initial,...messages] = legacy.messages || [];
    existing.push({id:legacy.id,demo:legacy.demo,sender:legacy.consumer,recipient:legacy.supplier,
      industry:sender.name,person:sender.contactPerson || sender.contact,email:sender.email,
      text:initial?.text || '',created:initial?.created,
      status:legacy.status==='Rejected'?'Closed':legacy.status==='Accepted'?'Responded':'Pending',
      accepted:legacy.status==='Accepted',messages});
  }
  return existing;
}

export async function inquiryAction(db,user,recordId,action,body) {
  check(user.role!=='admin','Use an industry account to send inquiries.',403);
  const users = await db.list('users');
  const inquiries = await listInquiries(db,users);
  if (!recordId) {
    const target = inquiryRecipient(user,await db.get('users',string(body.recipient,'Receiving industry',120)));

    check(!inquiries.some(item=>item.status!=='Closed' && [item.sender,item.recipient].includes(user.id) &&
      [item.sender,item.recipient].includes(target.id)),'An open inquiry already exists with this industry.',409);
    return db.save('inquiries',{id:id(),sender:user.id,recipient:target.id,demo:user.demo,
      industry:user.name,person:user.contactPerson || 'Not provided',
      email:user.email,text:string(body.text ?? '','Inquiry message',1500,true),
      status:'Pending',accepted:false,messages:[],created:now()});
  }
  const inquiry = inquiries.find(item=>item.id===recordId && [item.sender,item.recipient].includes(user.id));
  check(inquiry,'Inquiry not found.',404);
  check(inquiry.status!=='Closed','This inquiry is closed.',409);
  if (action==='close') {
    inquiry.status='Closed';
  } else if (action==='respond') {
    check(inquiry.recipient===user.id || inquiry.status==='Responded','The receiving industry must respond first.',403);
    const message = string(body.text ?? '','Inquiry response',1500,true);
    check(message || (inquiry.recipient===user.id && body.accept===true),'Enter a response or accept the inquiry.');
    if (message) inquiry.messages.push({sender:user.id,text:message,created:now()});
    if (inquiry.recipient===user.id && body.accept===true) inquiry.accepted=true;
    inquiry.status='Responded';
  } else check(false,'Invalid inquiry action.',404);
  return db.save('inquiries',inquiry);
}

function terms(body,listing) {
  const rawKg = number(body.kg,'Quantity in kg',0.001,listing.kg-(listing.reserved||0));
  const kg = Math.round(rawKg*1000)/1000;
  check(Math.abs(rawKg-kg)<0.0000001,'Quantity may have up to three decimal places.');
  return {kg,price:number(body.price,'Price per kg',0,10000000),quality:string(body.quality,'Material quality',120),

    other:string(body.other ?? '','Other exchange terms',1200,true)};
}

export async function exchangeAction(db,user,recordId,action,body,statusOf) {
  if (!recordId) {
    const listing = await db.get('listings',string(body.listing,'Listing',120));
    const consumer = await db.get('users',string(body.consumer,'Consumer',120));
    const supplier = listing && await db.get('users',listing.owner);
    const parties = [supplier?.id,consumer?.id];
    const ownRoleValid = supplier?.id===user.id ? canSupply(user) : canConsume(user);
    check(listing && supplier && consumer && parties.includes(user.id) && supplier.id!==consumer.id &&
      ownRoleValid && sameScope(listing,user) && sameScope(consumer,user) && !listing.hidden &&
      listing.status==='Available' && (consumer.id===user.id || canConsume(consumer)),
      'Choose available stock and a participating consumer.',403);
    const inquiries = await listInquiries(db,await db.list('users'));
    check(inquiries.some(item=>item.accepted && parties.includes(item.sender) && parties.includes(item.recipient)),
      'An accepted inquiry between these industries is required.',409);
    check(!(await db.list('exchanges')).some(item=>item.listing===listing.id && item.consumer===consumer.id && !exchangeClosed(item)),
      'An active exchange already exists for this listing and consumer.',409);
    const initial = terms(body,listing);
    return db.save('exchanges',{id:id(),demo:user.demo,supplier:supplier.id,consumer:consumer.id,listing:listing.id,
      material:listing.material,category:listing.category,state:listing.state,kg:initial.kg,price:initial.price,
      terms:initial,version:1,approvals:[],status:'Negotiation',messages:[],history:[{status:'Negotiation',at:now()}]});
  }

  const stored = await db.get('exchanges',recordId);
  check(isParticipant(stored,user),'Exchange not found.',404);
  const exchange = normalizeExchange(stored);
  check(!exchangeClosed(exchange),'This exchange is closed.',409);
  const listing = await db.get('listings',exchange.listing);
  check(listing,'The listing for this exchange is unavailable.',409);
  const from = exchange.status;
  const pending = ['Negotiation','Agreement Pending'].includes(from);
  if (['terms','agree'].includes(action)) {
    check(pending,'The negotiated terms are locked.',409);
    check(body.version===exchange.version,'The terms changed. Open the latest version and try again.',409);
  }
  if (action==='message') {
    exchange.messages.push({sender:user.id,text:string(body.text,'Message',1500),created:now()});
  } else if (action==='terms') {
    const revised = terms(body,listing);
    if (exchange.terms.transport!==undefined) revised.transport=exchange.terms.transport;
    if (Object.keys(revised).some(key=>revised[key]!==exchange.terms[key])) {
      exchange.terms=revised;
      exchange.kg=revised.kg;
      exchange.price=revised.price;
      exchange.version++;
      exchange.approvals=[];
      exchange.status='Negotiation';
    }
  } else if (action==='agree') {
    const reviewed = terms(exchange.terms,listing);
    // Acknowledgements are tied to the exact immutable version reviewed by each participant.
    if (!exchange.approvals.includes(user.id)) exchange.approvals.push(user.id);
    if (exchange.approvals.includes(exchange.supplier) && exchange.approvals.includes(exchange.consumer)) {
      check(listing.status==='Available' && !listing.hidden && listing.material===exchange.material &&
        (!exchange.category || listing.category===exchange.category) && (!exchange.state || listing.state===exchange.state),
      'The listed material or availability changed.',409);
      listing.reserved = Math.round(((listing.reserved||0)+reviewed.kg)*1000)/1000;
      listing.status = statusOf(listing);
      await db.save('listings',listing);
      exchange.status='Agreed';
    } else exchange.status='Agreement Pending';
  } else if (action==='receipt') {
    check(user.id===exchange.consumer && from==='Agreed','The consumer can confirm receipt after both parties agree.',409);
    check((listing.reserved||0)>=exchange.kg && listing.kg>=exchange.kg,'Inventory reservation is incomplete.',409);
    listing.reserved=Math.round((listing.reserved-exchange.kg)*1000)/1000;
    listing.kg=Math.round((listing.kg-exchange.kg)*1000)/1000;
    listing.status=statusOf(listing);
    await db.save('listings',listing);
    exchange.status='Completed';
  } else if (action==='cancel') {

    if (hasReservation(from)) {
      listing.reserved=Math.max(0,Math.round((listing.reserved-exchange.kg)*1000)/1000);
      listing.status=statusOf(listing);
      await db.save('listings',listing);
    }
    exchange.status='Cancelled';
  } else check(false,'Invalid exchange action.',404);
  if (from!==exchange.status) exchange.history.push({status:exchange.status,at:now()});
  return db.save('exchanges',exchange);
}


