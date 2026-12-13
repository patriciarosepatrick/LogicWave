import { transaction } from '../src/db.js';
import { account, attachment, check, hash, id, imageTypes, industryRole, industryTypes, material, now, passwordHash, phoneNumber, profile, publicUser, string, token, verify } from '../src/domain.js';
import { cities, families, frequencies, recommend } from '../src/matching.js';
import { seed } from '../src/demo.js';
import { exchangeAction, exchangeClosed, inquiryAction, inquiryRecipient, listInquiries, normalizeExchange } from '../src/trade.js';

import { deleteAccount } from '../src/account-deletion.js';

const demoEnabled = () => process.env.ENABLE_DEMO === 'true' || (!process.env.VERCEL && process.env.ENABLE_DEMO !== 'false');
const supplier = user => ['supplier','both'].includes(user.role);
const consumer = user => ['consumer','both'].includes(user.role);
const peer = (record,user) => record && [record.supplier,record.consumer].includes(user.id);
const statusOf = item => item.availability === 'Exchanged' || item.kg <= 0 ? 'Exchanged' :
  item.availability === 'Unavailable' ? 'Unavailable' :
  item.availability === 'Reserved' || item.reserved >= item.kg ? 'Reserved' : 'Available';
const cleanListing = ({ file,...item }) => ({ ...item, attachment:file?.name, hasImage:imageTypes.includes(file?.type) });
const visibleTo = (record,user) => Boolean(record.demo) === Boolean(user.demo);
const inScope = (rows,user) => rows.filter(row=>visibleTo(row,user));
const sessionCookie = (value, age) => 'resource_session='+value+'; Path=/; HttpOnly; SameSite=Strict; Max-Age='+age+(process.env.VERCEL ? '; Secure' : '');
const missing = () => check(false,'Page or action not found.',404);
const freeStock = listings => listings.map(item=>({...item,kg:Math.round((item.kg-(item.reserved||0))*1000)/1000}));
const owned = (item,user) => check(item && item.owner === user.id,'Record not found.',404);

async function readBody(req) {
  if (req.method === 'GET') return {};
  check((req.headers['content-type'] || '').startsWith('application/json'),'Expected JSON.',415);
  if (req.body !== undefined) {
    const body = typeof req.body === 'string' ? JSON.parse(req.body) : req.body;
    check(body && typeof body==='object' && !Array.isArray(body),'Expected a JSON object.');
    return body;
  }
  const chunks = [];
  let length = 0;
  for await (const chunk of req) {
    length += chunk.length;
    check(length <= 1500000,'Request is too large.',413);
    chunks.push(chunk);
  }
  try {
    const body = JSON.parse(Buffer.concat(chunks).toString());
    check(body && typeof body==='object' && !Array.isArray(body),'Expected a JSON object.');
    return body;
  } catch { check(false,'Invalid JSON.'); }
}

async function authenticate(db, route, body, req, res) {
  if (route === 'demo') check(demoEnabled(),'Demo access is disabled.',404);
  const email = route === 'demo' ? string(body.role,'Demo role')+'@demo.resource.test' : string(body.email,'Email').toLowerCase();
  const key = hash(email);
  const limit = await db.get('limits',key);
  check(!limit || limit.until <= Date.now() || limit.count < 8,'Too many attempts. Try again in 15 minutes.',429);
  const users = await db.list('users');
  let user = users.find(entry=>entry.email===email);
  if (route === 'signup') {
    check(!user && !email.endsWith('@demo.resource.test'),'This email address is unavailable.',409);
    user = await db.save('users',{...account(body),id:id(),created:now()});
  } else if (route === 'login') {
    const supplied = body.password;
    check(typeof supplied==='string' && supplied.length>0 && supplied.length<=128,'Enter a valid password.');
    const valid = user ? verify(supplied,user.password) : (passwordHash(supplied),false);
    if (!valid || (user.demo && !demoEnabled())) {
      const ip = hash('auth:'+String(req.headers['x-vercel-forwarded-for'] || req.socket.remoteAddress));
      const ipLimit = await db.get('limits',ip);
      check(!ipLimit || ipLimit.until <= Date.now() || ipLimit.count < 30,'Too many attempts. Try again in 15 minutes.',429);
      for (const [entry, previous] of [[key,limit],[ip,ipLimit]]) {
        const active = previous?.until > Date.now();
        await db.save('limits',{id:entry,count:active?previous.count+1:1,until:active?previous.until:Date.now()+900000});
      }
      return { authError:true };
    }
  } else check(user?.demo,'Unknown demo account.',404);
  await db.remove('limits',key);
  const secret = token();
  await db.save('sessions',{id:hash(secret),user:user.id,roleSelected:user.role==='admin',expires:Date.now()+604800000});
  res.setHeader('Set-Cookie',sessionCookie(secret,604800));
  return {...publicUser(user),roleRequired:user.role!=='admin'};
}

async function handle(db, route, method, body, req, res) {

  if (method==='POST' && ['login','signup','demo'].includes(route)) {
    if (route==='demo' || (route==='login' && demoEnabled() && typeof body.email==='string' && body.email.toLowerCase().endsWith('@demo.resource.test'))) await seed(db);
    return authenticate(db,route,body,req,res);
  }
  const secret = /(?:^|; )resource_session=([a-f0-9]{64})(?:;|$)/.exec(req.headers.cookie || '')?.[1];
  const session = secret && await db.get('sessions',hash(secret));
  if (route==='logout' && method==='POST') {
    if (session) await db.remove('sessions',session.id);
    res.setHeader('Set-Cookie',sessionCookie('',0));
    return {};
  }
  check(session?.expires > Date.now(),'Sign in to continue.',401);
  const user = await db.get('users',session.user);
  check(user && (!user.demo || demoEnabled()),'Sign in to continue.',401);
  const [area, recordId, action] = route.split('/');
  if (area==='me' && method==='GET') return {...publicUser(user),roleRequired:user.role!=='admin' && !session.roleSelected};
  if (area==='role' && method==='POST') {
    check(user.role!=='admin','Administrator role cannot be changed here.',403);
    user.role=industryRole(body.role);
    await db.save('users',user);
    await db.save('sessions',{...session,roleSelected:true});
    return {...publicUser(user),roleRequired:false};
  }
  check(user.role==='admin' || session.roleSelected,'Select a workspace role to continue.',403);
  if (area==='profile' && method==='DELETE') {
    check(body.confirm===true,'Confirm that you want to delete your profile.');
    await deleteAccount(db,user,statusOf);
    res.setHeader('Set-Cookie',sessionCookie('',0));
    return {};
  }
  if (area==='inquiries' && recordId && action==='recipient' && method==='GET') {
    const target=inquiryRecipient(user,await db.get('users',recordId));
    return {name:target.name,person:target.contactPerson,email:target.email,
      phone:phoneNumber(target.phone || target.contact)?.display};
  }
  if (area==='profile' && method==='PUT') {
    const update=profile(body,user);
    check(update.email===user.email || (!update.email.endsWith('@demo.resource.test') &&
      !(await db.list('users')).some(item=>item.email===update.email && item.id!==user.id)),'This email address is unavailable.',409);
    return publicUser(await db.save('users',{...user,...update}));
  }

  if (area==='workspace' && method==='GET') {
    const listings = inScope(await db.list('listings'),user);
    const requirements = inScope(await db.list('requirements'),user);
    const exchanges = [];
    for (const stored of inScope(await db.list('exchanges'),user).filter(item=>user.role==='admin' || peer(item,user))) {
      const item=normalizeExchange(stored);
      if (item.status!==stored.status) await db.save('exchanges',item);
      exchanges.push(item);
    }
    const users = inScope(await db.list('users'),user);
    const inquiries = inScope(await listInquiries(db,users),user).filter(item=>[item.sender,item.recipient].includes(user.id));
    const admin = user.role==='admin';
    const ownDemands = requirements.filter(item=>item.owner===user.id);
    const available = freeStock(listings);
    const availableMatches = consumer(user) ? ownDemands.reduce((sum,item)=>sum+recommend(item,available,users).length,0) : 0;
    return { listings:listings.filter(item=>admin || item.owner===user.id || (!item.hidden && (consumer(user) || item.status==='Available'))).map(cleanListing),
      requirements:admin?requirements:ownDemands, availableMatches,
      exchanges:exchanges.filter(item=>admin || peer(item,user)).sort((a,b)=>
        String(b.history?.at(-1)?.at || '').localeCompare(String(a.history?.at(-1)?.at || ''))).map(item=>{
        const {approvals,messages,history,dispatch,deliveryUpdate,terms,...exchange}=item;
        const {delivery,...currentTerms}=terms;
        return {...exchange,terms:currentTerms,messages:admin?[]:messages,agreedByViewer:approvals.includes(user.id)};
      }),
      inquiries,
      users:users.map(item=>admin?publicUser(item):{id:item.id,name:item.name,industry:item.industry,location:item.location,role:item.role,demo:item.demo}),
      reports:admin?inScope(await db.list('reports'),user):[] };
  }
  if (['listings','requirements'].includes(area)) {
    const listing = area==='listings';
    const current = recordId && await db.get(area,recordId);
    if (listing && ['file','image','contact'].includes(action) && method==='GET') {
      check(current && visibleTo(current,user) &&
        (!current.hidden || current.owner===user.id || user.role==='admin'),'Listing not found.',404);
      if (action==='contact') {
        check(consumer(user) || current.owner===user.id || user.role==='admin','Select a consumer role to view seller contact details.',403);
        const seller=await db.get('users',current.owner);
        check(seller && visibleTo(seller,user),'Seller not found.',404);
        return {name:seller.name,contactPerson:seller.contactPerson,location:seller.location,email:seller.email,
          phone:phoneNumber(seller.phone ?? seller.contact)};
      }
      const inline=action==='image';
      check(current.file && (!inline || imageTypes.includes(current.file.type)),'Attachment not found.',404);
      return {download:current.file,inline};
    }
    if (listing && action==='report' && method==='POST') {
      check(current && !current.hidden && visibleTo(current,user) && current.owner!==user.id,'Listing not found.',404);
      const reportId = user.id+':'+current.id;
      check(!await db.get('reports',reportId),'You already reported this listing.',409);
      return db.save('reports',{id:reportId,listing:current.id,material:current.material,owner:user.id,demo:user.demo,reason:string(body.reason,'Reason',500),status:'Open',created:now()});
    }
    if (!listing && action==='matches' && method==='POST') {
      check(consumer(user),'Select a consumer role to find matches.',403);
      owned(current,user);
      const listings = freeStock(inScope(await db.list('listings'),user));
      const matches = recommend(current,listings,inScope(await db.list('users'),user)).map(match=>({...match,id:hash(current.id+JSON.stringify(match))}));
      for (const old of await db.list('matches')) if (old.requirement===current.id) await db.remove('matches',old.id);
      for (const match of matches) await db.save('matches',{...match,requirement:current.id});
      return matches;
    }
    check(listing?supplier(user):consumer(user),'Your role cannot manage these records.',403);
    if (recordId) owned(current,user);
    if (listing && action==='availability' && method==='PUT') {
      check(current,'Listing not found.',404);
      check(['Available','Unavailable'].includes(body.availability),'Select Available or Unavailable.');
      check(body.availability!=='Available' || current.kg>0,'Add stock before making this listing available.',409);
      const updated={...current,availability:body.availability,updated:now()};
      updated.status=statusOf(updated);
      return cleanListing(await db.save(area,updated));
    }
    if (method==='DELETE') {
      check(current,'Record not found.',404);
      if (listing) check(!(await db.list('exchanges')).some(item=>item.listing===current.id && !exchangeClosed(item)),'Close outstanding exchange requests before deleting this listing.',409);
      if (!listing) for (const match of await db.list('matches')) if (match.requirement===current.id) await db.remove('matches',match.id);
      await db.remove(area,current.id);
      return {};
    }
    if (method==='POST' || method==='PUT') {
      const data = material(body,listing,current);
      const record = {...current,...data,id:current?.id||id(),owner:user.id,demo:user.demo,updated:now()};
      if (listing) {
        check(data.kg >= (current?.reserved||0),'Quantity cannot be lower than existing reservations.',409);
        check(!current?.reserved || (data.material===current.material && data.category===current.category && data.state===current.state && data.availability!=='Exchanged'),'Keep the reserved material and state until the exchange closes.',409);
        record.status = statusOf(record);
        record.file = body.file===undefined ? current?.file : attachment(body.file);
      }
      const saved = await db.save(area,record);
      return listing?cleanListing(saved):saved;
    }
  }

  if (area==='inquiries' && method==='POST') return inquiryAction(db,user,recordId,action,body);
  if (area==='exchanges' && method==='POST') return exchangeAction(db,user,recordId,action,body,statusOf);
  if (area==='reports' && method==='POST') {
    check(user.role==='admin','Administrator access required.',403);
    const report = await db.get(area,recordId);
    check(report && visibleTo(report,user),'Report not found.',404);
    check(report.status==='Open' && ['Dismissed','Listing hidden'].includes(body.status),'Invalid report decision.',409);
    if (body.status==='Listing hidden') {
      const listing = await db.get('listings',report.listing);
      if (listing) await db.save('listings',{...listing,hidden:true});
    }
    return db.save(area,{...report,status:body.status});
  }
  return missing();
}

export default async function handler(req,res) {
  res.setHeader('Cache-Control','no-store');
  res.setHeader('X-Content-Type-Options','nosniff');
  res.setHeader('Content-Type','application/json; charset=utf-8');
  try {
    const url = new URL(req.url,'http://localhost');
    const route = url.searchParams.get('route') || url.pathname.replace(/^\/api\//,'');
    check(['GET','POST','PUT','DELETE'].includes(req.method),'Method not allowed.',405);
    if (req.method!=='GET') {
      check(req.headers['sec-fetch-site']!=='cross-site','Cross-origin request denied.',403);
      if (req.headers.origin) check(new URL(req.headers.origin).host===req.headers.host,'Cross-origin request denied.',403);
    }
    if (route==='config' && req.method==='GET') {
      return res.end(JSON.stringify({families,cities:Object.keys(cities),frequencies:Object.keys(frequencies),industryTypes,demo:demoEnabled()}));
    }
    const body = await readBody(req);
    const result = await transaction(db=>handle(db,route,req.method,body,req,res));
    if (result.authError) check(false,'Email or password is incorrect.',401);
    if (result.download) {
      res.setHeader('Content-Type',result.download.type);
      res.setHeader('Content-Security-Policy',"default-src 'none'; sandbox");
      res.setHeader('Content-Disposition',(result.inline?'inline':'attachment')+"; filename*=UTF-8''"+encodeURIComponent(result.download.name));
      return res.end(Buffer.from(result.download.data,'base64'));
    }
    res.end(JSON.stringify(result));
  } catch (error) {
    if (!error.status) console.error(error);
    if (error.code==='DATABASE_NOT_CONFIGURED') {
      res.statusCode=503;
      return res.end(JSON.stringify({error:'The ReSource database is not configured for this deployment.'}));
    }
    res.statusCode = error.status || 500;
    res.end(JSON.stringify({error:error.status?error.message:'An unexpected error occurred. Try again.'}));
  }
}

export async function provisionAdmin() {
  const { ADMIN_EMAIL, ADMIN_PASSWORD } = process.env;
  const entry = account({email:ADMIN_EMAIL,password:ADMIN_PASSWORD,role:'both',name:'ReSource Administration',industry:'Other Industries',location:'India',contact:'Platform administrator',contactPerson:'ReSource administrator'});
  await transaction(async db=>{
    check(!(await db.list('users')).some(user=>user.email===entry.email),'That email already belongs to an account.');
    await db.save('users',{...entry,id:id(),role:'admin',created:now()});
  });
}




