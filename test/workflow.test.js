import test from 'node:test';
import assert from 'node:assert/strict';
import handler from '../api/index.js';

process.env.SQLITE_PATH = ':memory:';
process.env.ENABLE_DEMO = 'true';

function client() {
  let cookie;
  return async (route, method='GET', body={}, expected=200, verifyHeader) => {
    const req = {method,body,url:'/api/index?route='+encodeURIComponent(route),
      headers:{cookie,'content-type':'application/json'},socket:{remoteAddress:'127.0.0.1'}};
    let response;
    const headers={};
    const res = {statusCode:200,setHeader(name,value) {headers[name]=value;if(name==='Set-Cookie') cookie=value.split(';')[0];},
      end(bytes) {response=Buffer.isBuffer(bytes)?bytes:JSON.parse(bytes);}};
    await handler(req,res);
    assert.equal(res.statusCode,expected,JSON.stringify(response));
    verifyHeader?.(headers);
    return response;
  };
}
import { transaction } from '../src/db.js';

const profile={industry:'Metal and Steel',location:'Chennai',contact:'Operations',contactPerson:'Industry Contact',password:'8letters'};
const listingInput={material:'Fly ash',category:'Minerals',quantity:10,unit:'tonnes',state:'Solid',
  location:'Oragadam',frequency:'Weekly',grade:'90%',price:1.5,tags:'class f',description:'Dry, screened, low-carbon Class F fly ash.'};
const requirement={...listingInput,grade:'80%',location:'Chennai',quantity:7,price:2,additional:'dry screened'};

test('existing platform supports role selection, profiles, matching, independent inquiries and versioned agreement', async () => {
  const seller=client(), buyer=client(), stranger=client();
  await stranger('workspace','GET',{},401);
  const sellerInput={...profile,name:'Workflow Supplier',email:'supplier@test.local',phone:'+91 98765 43210'};
  const buyerInput={...profile,name:'Workflow Consumer',email:'consumer@test.local'};
  await seller('signup','POST',{...sellerInput,password:'1234567'},400);
  const supplier=await seller('signup','POST',sellerInput);
  assert.equal(supplier.roleRequired,true);
  await seller('workspace','GET',{},403);
  await seller('role','POST',{role:'admin'},400);
  await seller('role','POST',{role:'supplier'});
  const consumer=await buyer('signup','POST',buyerInput);
  await buyer('role','POST',{role:'consumer'});
  assert.equal((await buyer('profile','PUT',{...buyerInput,industry:'Construction and Building Materials'})).industry,'Construction and Building Materials');
  await buyer('profile','PUT',{...buyerInput,email:sellerInput.email},409);
  await buyer('listings','POST',listingInput,403);
  const image='iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jlWQAAAAASUVORK5CYII=';
  const listing=await seller('listings','POST',{...listingInput,description:'',file:{name:'spec.png',type:'image/png',data:image}});
  assert.equal(listing.description,'');
  assert.equal(listing.hasImage,true);
  const listingRoute='listings/'+listing.id;
  const assertInline=headers=>{
    assert.equal(headers['Content-Type'],'image/png');
    assert.match(headers['Content-Disposition'],/^inline/);
  };
  assert.equal((await seller(listingRoute+'/image','GET',{},200,assertInline)).toString('base64'),image);
  assert.equal((await buyer(listingRoute+'/file')).toString('base64'),image);
  await stranger(listingRoute+'/image','GET',{},401);
  await stranger(listingRoute+'/contact','GET',{},401);
  await buyer('logout','POST');
  await buyer('login','POST',{email:buyerInput.email,password:profile.password});
  await buyer('role','POST',{role:'consumer'});
  assert.equal((await buyer(listingRoute+'/image','GET',{},200,assertInline)).toString('base64'),image);
  assert.equal((await buyer('workspace')).listings.find(item=>item.id===listing.id).hasImage,true);
  const contact=await buyer(listingRoute+'/contact');
  assert.equal(contact.name,supplier.name);
  assert.equal(contact.contactPerson,profile.contactPerson);
  assert.equal(contact.email,sellerInput.email);
  assert.equal(contact.location,sellerInput.location);
  assert.equal(contact.phone.dial,'+919876543210');
  const {contact:legacyContact,...editable}=sellerInput;
  const updated=await seller('profile','PUT',{...editable,phone:'044 12345678'});
  assert.equal(updated.contact,legacyContact);
  assert.equal((await buyer(listingRoute+'/contact')).phone.dial,'04412345678');
  await seller('listings/'+listing.id,'PUT',{...listingInput,description:'Updated dry screened specifications'});
  await buyer('listings/'+listing.id,'PUT',listingInput,403);
  const demand=await buyer('requirements','POST',requirement);
  assert.equal((await buyer('workspace')).availableMatches,1);
  await buyer(listingRoute+'/availability','PUT',{availability:'Unavailable'},403);
  await seller(listingRoute+'/availability','PUT',{availability:'Unavailable'});
  const unavailable=await buyer('workspace');
  assert.equal(unavailable.availableMatches,0);
  assert.equal(unavailable.listings.find(item=>item.id===listing.id).status,'Unavailable');
  assert.deepEqual(await buyer('requirements/'+demand.id+'/matches','POST'),[]);
  await seller(listingRoute+'/availability','PUT',{availability:'Available'});
  assert.equal((await buyer('workspace')).availableMatches,1);
  await buyer('requirements/'+demand.id,'PUT',{...requirement,price:1},200);
  assert.equal((await buyer('workspace')).availableMatches,0);
  await buyer('requirements/'+demand.id,'PUT',requirement);
  const [match]=await buyer('requirements/'+demand.id+'/matches','POST');
  assert.equal(match.parts[0].company,supplier.name);
  assert.equal(match.parts[0].overlap,1);
  assert.ok(match.score>=0 && match.score<=100);
  assert.equal(match.budgetSavings,3500);
  assert.equal(match.potentialDiversion,7000);
  const terms={consumer:consumer.id,listing:listing.id,kg:7000,price:1.5,quality:'Class F'};
  await buyer('exchanges','POST',terms,409);
  const recipient=await buyer('inquiries/'+supplier.id+'/recipient');
  assert.equal(recipient.name,supplier.name);
  assert.equal(recipient.person,sellerInput.contactPerson);
  assert.equal(recipient.email,sellerInput.email);
  assert.equal(recipient.phone,'044 12345678');
  assert.equal((await seller('inquiries/'+consumer.id+'/recipient')).email,buyerInput.email);
  await stranger('inquiries/'+supplier.id+'/recipient','GET',{},401);
  const inquiry=await buyer('inquiries','POST',{recipient:supplier.id,industry:consumer.name,person:'Contact',email:buyerInput.email,text:''});
  assert.equal(inquiry.status,'Pending');
  assert.equal(inquiry.person,buyerInput.contactPerson);
  assert.equal((await seller('workspace')).inquiries[0].id,inquiry.id);
  await buyer('inquiries','POST',{recipient:supplier.id,industry:consumer.name,person:'Contact',email:buyerInput.email},409);
  await buyer('inquiries/'+inquiry.id+'/respond','POST',{accept:true},403);
  assert.equal((await seller('inquiries/'+inquiry.id+'/respond','POST',{text:'Happy to talk.',accept:true})).status,'Responded');
  assert.equal((await buyer('workspace')).exchanges.length,0);
  const exchange=await buyer('exchanges','POST',terms);
  assert.equal(exchange.status,'Negotiation');
  assert.equal(exchange.terms.transport,undefined);
  await supplierExchangeChecks(seller,buyer,exchange,terms);
  await buyer('inquiries/'+inquiry.id+'/close','POST');
  const workspace=await seller('workspace');
  assert.equal(workspace.listings[0].kg,3000);
  assert.equal(workspace.listings[0].reserved,0);
  assert.equal(workspace.exchanges[0].status,'Completed');
  assert.equal(workspace.exchanges[0].approvals,undefined);
  assert.equal(workspace.inquiries[0].status,'Closed');
  assert.equal((await buyer('workspace')).availableMatches,0);
  await buyer('requirements/'+demand.id,'DELETE');
  await seller('listings/'+listing.id,'DELETE');
  await seller('logout','POST');
  await seller('login','POST',{email:sellerInput.email,password:'incorrect password'},401);
  assert.equal((await seller('login','POST',{email:sellerInput.email,password:profile.password})).roleRequired,true);
  await seller('workspace','GET',{},403);
});

async function supplierExchangeChecks(seller,buyer,exchange,terms) {
  const route='exchanges/'+exchange.id;
  await buyer('exchanges','POST',terms,409);
  await seller(route+'/message','POST',{text:'Can we revise the price?'});
  await buyer(route+'/receipt','POST',{},409);
  assert.equal((await buyer(route+'/agree','POST',{version:1})).status,'Agreement Pending');
  const revised=await seller(route+'/terms','POST',{...terms,version:1,price:1.4});
  assert.equal(revised.version,2);
  assert.equal(revised.status,'Negotiation');
  await buyer(route+'/agree','POST',{version:1},409);
  assert.equal((await seller(route+'/agree','POST',{version:2})).status,'Agreement Pending');
  assert.equal((await seller(route+'/agree','POST',{version:2})).status,'Agreement Pending');
  assert.equal((await buyer(route+'/agree','POST',{version:2})).status,'Agreed');
  assert.equal((await seller('workspace')).listings[0].reserved,7000);
  assert.equal((await seller('workspace')).exchanges[0].status,'Agreed');
  assert.equal((await buyer('workspace')).exchanges[0].status,'Agreed');
  assert.equal(await transaction(async db=>(await db.get('exchanges',exchange.id)).status),'Agreed');
  await seller(route+'/delivery','POST',{dispatch:'No longer supported'},404);
  await seller(route+'/receipt','POST',{},409);
  assert.equal((await buyer(route+'/receipt','POST')).status,'Completed');
}

test('existing demo matches and moderation still work', async () => {
  const buyer=client(), admin=client();
  await buyer('demo','POST',{role:'buyer'});
  await buyer('role','POST',{role:'consumer'});
  const matches=await buyer('requirements/demo-requirement/matches','POST');
  assert.ok(matches.some(match=>match.parts.length===1));
  assert.ok(matches.some(match=>match.parts.length===2));
  assert.ok(matches.every(match=>match.parts.reduce((sum,item)=>sum+item.contributed,0)===10000));
  const report=await buyer('listings/demo-listing-1/report','POST',{reason:'Test moderation'});
  await buyer('reports/'+report.id,'POST',{status:'Listing hidden'},403);
  await admin('demo','POST',{role:'admin'});
  assert.ok((await admin('workspace')).reports.some(item=>item.id===report.id));
  await admin('reports/'+report.id,'POST',{status:'Listing hidden'});
  assert.ok(!(await buyer('workspace')).listings.some(item=>item.id==='demo-listing-1'));
  assert.ok((await buyer('requirements/demo-requirement/matches','POST')).every(match=>match.parts.length===2));
});

test('legacy accepted connections and reserved exchanges remain usable', async () => {
  const buyer=client(), seller=client();
  await transaction(async db=>{
    await db.save('connections',{id:'legacy-link',demo:true,consumer:'demo-buyer',supplier:'demo-supplier2',status:'Accepted',
      messages:[{sender:'demo-buyer',text:'Original inquiry',created:'2026-12-01T12:00:00Z'}]});
    const listing=await db.get('listings','demo-listing-2');
    await db.save('listings',{...listing,reserved:100});
    await db.save('exchanges',{id:'legacy-trade',demo:true,consumer:'demo-buyer',supplier:'demo-supplier2',
      listing:listing.id,kg:100,price:1.3,material:'Fly ash',status:'Exchange Confirmed',messages:[],
      history:[{status:'Exchange Confirmed'}]});
  });
  await buyer('demo','POST',{role:'buyer'});
  await buyer('role','POST',{role:'consumer'});
  await seller('demo','POST',{role:'supplier2'});
  await seller('role','POST',{role:'supplier'});
  assert.equal((await buyer('workspace')).inquiries[0].text,'Original inquiry');
  assert.equal((await buyer('workspace')).exchanges[0].status,'Agreed');
  assert.equal(await transaction(async db=>(await db.get('exchanges','legacy-trade')).status),'Agreed');

  assert.equal((await buyer('exchanges/legacy-trade/receipt','POST')).status,'Completed');
});



test('confirmed profile deletion revokes sessions, removes records and frees reserved stock', async () => {
  const buyer=client(), secondSession=client(), seller=client();
  const email='delete-buyer@test.local';
  const sellerEmail='keep-seller@test.local';
  const account=await buyer('signup','POST',{...profile,name:'Delete Buyer',email});
  await buyer('role','POST',{role:'consumer'});
  await secondSession('login','POST',{email,password:profile.password});
  await secondSession('role','POST',{role:'consumer'});
  const supplier=await seller('signup','POST',{...profile,name:'Keep Seller',email:sellerEmail});
  await seller('role','POST',{role:'supplier'});
  const listing=await seller('listings','POST',listingInput);
  const demand=await buyer('requirements','POST',requirement);
  await buyer('requirements/'+demand.id+'/matches','POST');
  const contact=await seller('inquiries','POST',{recipient:account.id,text:'Can we trade?'});
  await buyer('inquiries/'+contact.id+'/respond','POST',{accept:true});
  const trade=await buyer('exchanges','POST',{consumer:account.id,listing:listing.id,kg:1000,price:1.5,quality:'Class F'});
  await buyer('exchanges/'+trade.id+'/agree','POST',{version:1});
  await seller('exchanges/'+trade.id+'/agree','POST',{version:1});
  await buyer('profile','DELETE',{},400);
  assert.equal((await buyer('me')).id,account.id);
  await buyer('profile','DELETE',{confirm:true});
  await buyer('me','GET',{},401);
  await secondSession('me','GET',{},401);
  await buyer('login','POST',{email,password:profile.password},401);
  await seller('inquiries/'+account.id+'/recipient','GET',{},404);
  const remaining=await seller('workspace');
  assert.equal(remaining.listings.find(item=>item.id===listing.id).reserved,0);
  assert.equal(remaining.exchanges.find(item=>item.id===trade.id).status,'Cancelled');
  assert.equal(remaining.exchanges.find(item=>item.id===trade.id).consumer,null);
  assert.equal(remaining.inquiries.some(item=>item.id===contact.id),false);
  await transaction(async db=>{
    assert.equal(await db.get('users',account.id),undefined);
    assert.equal(await db.get('requirements',demand.id),undefined);
    assert.equal((await db.list('matches')).some(item=>item.requirement===demand.id),false);
  });
  assert.equal((await seller('me')).id,supplier.id);
});


test('new industry can sign up, sign in and select a role without contact information', async () => {
  const clientA=client();
  const input={name:'Northbay Demo Industry',industry:'Power and Energy',location:'Chennai',
    email:'no-contact@test.local',password:'8letters'};
  const registered=await clientA('signup','POST',input);
  assert.equal(registered.email,input.email);
  assert.equal(registered.contactPerson,'');
  assert.equal(registered.phone,'');
  assert.equal(registered.contact,'');
  assert.equal(registered.roleRequired,true);
  await clientA('logout','POST');
  const signedIn=await clientA('login','POST',{email:input.email,password:input.password});
  assert.equal(signedIn.id,registered.id);
  await clientA('role','POST',{role:'supplier'});
  await clientA('workspace');
  const updated=await clientA('profile','PUT',{...input,contactPerson:'Demo Contact',phone:'044 12345678'});
  assert.equal(updated.phone,'044 12345678');
  assert.equal(updated.contactPerson,'Demo Contact');
});

