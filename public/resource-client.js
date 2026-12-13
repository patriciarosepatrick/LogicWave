import { industryTypes } from './industry-types.js';

const app = document.querySelector('#app');
const dialog = document.querySelector('#dialog');
const toast = document.querySelector('#toast');
const money = new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR',maximumFractionDigits:2});
const decimal = new Intl.NumberFormat('en-IN',{maximumFractionDigits:3});
const esc = value => String(value ?? '').replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
const kg = value => decimal.format(value)+' kg';
const rupees = value => value===null?'Unavailable':money.format(value);
const endpoint = route => '/api/index?route='+encodeURIComponent(route);
const button = (label,act,id='',style='secondary') => '<button type="button" class="'+style+'" data-act="'+act+'" data-id="'+esc(id)+'">'+label+'</button>';
const label = (text,control,wide=false,required=/\brequired\b/.test(control.replace(/"[^"]*"|'[^']*'/g,'').split('>')[0])) => '<label class="field'+(wide?' full':'')+'"><span>'+text+(required?' <span class="required" aria-hidden="true">*</span>':' <span class="optional">(Optional)</span>')+'</span>'+control+'</label>';
const input = (name,value='',type='text',extra='') => '<input name="'+name+'" type="'+type+'" value="'+esc(value)+'" '+extra+'>';
const select = (name,options,value,required=false) => '<select name="'+name+'" '+(required?'required':'')+'>'+options.map(option=>{
  const [key,text]=Array.isArray(option)?option:[option,option];
  return '<option value="'+esc(key)+'" '+(key===value?'selected':'')+'>'+esc(text)+'</option>';
}).join('')+'</select>';
const area = (name,value='',attributes='required maxlength="1500"') => '<textarea name="'+name+'" '+attributes+'>'+esc(value)+'</textarea>';
const pill = text => '<span class="pill">'+esc(text)+'</span>';
const demo = item => item.demo?' <span class="pill demo">Demo</span>':'';
const empty = text => '<div class="empty">'+esc(text)+'</div>';
const heading = (name,description,action='') => '<header class="heading split"><div><div class="eyebrow">ReSource workspace</div><h1>'+name+'</h1><p>'+description+'</p></div>'+action+'</header>';
const brand = '<a class="brand" href="/"><img src="/resource-logo.png" alt="ReSource" width="184" height="62"></a>';
const byId = (collection,id) => data[collection].find(item=>item.id===id);
const company = id => id===null?'Deleted industry':data.users.find(user=>user.id===id)?.name || 'Industry';
const allowed = role => [role,'both'].includes(user?.role);
let user, config, data, page='Overview', matchList=[], requirementId, timer, search='', category='', stockStatus='';
let loadError = '';

async function api(route,method='GET',body={}) {
  const response = await fetch(endpoint(route),method==='GET'?{}:{method,headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
  const result = await response.json().catch(()=>null);
  if (!response.ok) throw Object.assign(new Error(result?.error || 'The ReSource API returned an unexpected response. Try again.'),{status:response.status});
  if (!result) throw new Error('The ReSource API returned an unexpected response. Try again.');
  return result;
}
function notify(message) {
  clearTimeout(timer);
  toast.textContent=message;
  timer=setTimeout(()=>{toast.textContent='';},4500);
}
function form(title,fields,submit,save,after = message => notify(message || 'Saved successfully.'),controls='') {
  if (dialog.open) dialog.close();
  delete dialog.dataset.exchangeId;
  dialog.innerHTML='<button type="button" class="close secondary" aria-label="Close" data-act="close">&#215;</button><h2>'+title+'</h2><form><div class="form-grid">'+fields+'</div><p class="error" role="alert"></p><div class="form-actions actions">'+controls+'<button'+(controls?' class="danger"':'')+'>'+submit+'</button></div></form>';
  dialog.showModal();
  const element=dialog.querySelector('form');
  element.addEventListener('submit',async event=>{
    event.preventDefault();
    const submitter=event.submitter;
    submitter.disabled=true;
    element.querySelector('.error').textContent='';
    try {
      const message=await save(Object.fromEntries(new FormData(element)),element);
      dialog.close();
      after(message);
    } catch(error) {
      element.querySelector('.error').textContent=error.message;
    } finally {submitter.disabled=false;}
  });
  return element;
}
async function refresh() { data=await api('workspace'); render(); }
function goto(next) { page=next; search=''; category=''; stockStatus=''; render(); window.scrollTo(0,0); }
function landing() {
  app.innerHTML='<div class="landing"><header class="top"><div class="top-inner">'+brand+'<div class="actions">'+button('Sign In','login','','ghost')+button('Sign Up','signup','','lime')+'</div></div></header>'+
    '<main><section class="hero"><div class="hero-inner"><div><div class="eyebrow">Industrial materials exchange</div><h1>Industrial waste.<br><em>Made useful.</em></h1><p>Find industrial by-products your facility can use, or give your surplus materials a second life with a nearby industry.</p><div class="actions">'+button('Sign Up','signup','','lime')+'<a class="button ghost" href="#about-resource">About Us</a>'+(config?.demo?button('Explore the demo','demo','','ghost'):'')+'</div></div><div class="visual" aria-hidden="true"><span class="visual-label right">SUPPLY &nbsp; / &nbsp; DEMAND</span><div class="orbit"><div class="symbiosis-emblem"><svg class="emblem-upper" viewBox="240 195 760 875"><use href="/resource-emblem.svg#upper"/></svg><svg class="emblem-lower" viewBox="240 195 760 875"><use href="/resource-emblem.svg#lower"/></svg></div></div><span class="visual-label">INDUSTRIAL SYMBIOSIS</span></div></div></section>'+
    '<section class="landing-section"><div class="eyebrow">How it works</div><h2>From surplus to supply</h2><div class="grid">'+[
      ['&#9638;','List or source materials','Publish available by-products or describe what your facility needs.'],
      ['&#9678;','Compare compatible suppliers','See why suppliers match and combine quantities when one listing cannot cover your demand.'],
      ['&#8644;','Agree and track an exchange','Compare estimated costs, contact suppliers, negotiate terms and track exchanges.']
    ].map(([icon,title,body])=>'<article class="card"><div class="glyph" aria-hidden="true">'+icon+'</div><h3>'+title+'</h3><p class="muted">'+body+'</p></article>').join('')+'</div></section>'+aboutContent(true)+'</main></div>';
  if(loadError) notify(loadError);
}
const navLabels={Overview:'Dashboard',Marketplace:'Marketplace',Listings:'Material Listings',Requirements:'Resource Requirements',
  Recommendations:'Intelligent Matches',Connections:'Industry Connections',Inquiry:'Inquiry',Exchanges:'Exchanges',
  Industries:'Industries',Reports:'Reports',Impact:'Exchange Impact',About:'About Us',Profile:'Industry Profile'};
const navIcons={Overview:'&#9638;',Marketplace:'&#9678;',Listings:'&#9636;',Requirements:'&#9776;',Recommendations:'&#10022;',Connections:'&#8644;',Inquiry:'&#9993;',Exchanges:'&#8694;',Industries:'&#9639;',Reports:'&#9873;',Impact:'&#9673;',About:'&#9432;',Profile:'&#9675;'};
function navigation() {
  if (user.role==='admin') return ['Overview','Industries','Listings','Requirements','Exchanges','Reports','Impact','Profile','About'];
  return ['Overview','Marketplace',...((allowed('supplier')||allowed('consumer'))?['Listings']:[]),...(allowed('consumer')?['Requirements','Recommendations']:[]),'Connections','Inquiry','Exchanges','Impact','Profile','About'];
}
function roleScreen() {
  const choices=[['supplier','Waste Supplier','List materials and manage industrial stock.'],
    ['consumer','Resource Consumer','Create requirements and compare suppliers.'],
    ['both','Both Supplier and Consumer','List your surplus and source materials for your operations.']];
  app.innerHTML='<div class="landing"><header class="top"><div class="top-inner">'+brand+button('Logout','logout','','ghost')+
    '</div></header><main class="landing-section"><div class="eyebrow">Industry workspace</div><h2>Choose your role</h2>'+
    '<p>Choose how '+esc(user.name)+' will use ReSource.</p><div class="grid role-grid">'+choices.map(([role,title,summary])=>
    '<article class="card"><h3>'+title+'</h3><p class="muted">'+summary+'</p>'+button('Continue as '+title,'role',role,'')+'</article>').join('')+'</div></main></div>';
}
function render() {
  if (user?.roleRequired) return roleScreen();
  if (!user || !data) return landing();
  const views={Overview:overview,Marketplace:inventory,Listings:inventory,Requirements:requirements,Recommendations:matchesView,Connections:connections,Inquiry:inquiries,Exchanges:exchanges,Industries:industries,Reports:reports,Impact:impactView,About:about,Profile:profileView};
  if (!navigation().includes(page)) page='Overview';
  app.innerHTML='<div class="shell"><aside class="sidebar">'+brand+'<nav aria-label="Workspace">'+navigation().map(name=>button('<span class="nav-icon" aria-hidden="true">'+navIcons[name]+'</span>'+navLabels[name],'nav',name,name===page?'active':'')).join('')+'</nav><div class="sidebar-bottom"><small>'+esc(user.email)+'</small>'+button('Logout','logout','','ghost')+'</div></aside><main class="main"><div class="bar"><strong>'+esc(navLabels[page])+'</strong><div class="row">'+pill(({supplier:'Waste Supplier',consumer:'Resource Consumer',both:'Supplier and Consumer',admin:'Administrator'})[user.role])+button('Logout','logout','','secondary mobile')+'</div></div>'+(user.demo?'<div class="demo-note">Demo workspace. Companies, prices and transactions are for demonstration.</div>':'')+views[page]()+'</main></div>';
  const query=app.querySelector('[name=search]');
  if(query) query.addEventListener('input',()=>{search=query.value;updateTable();});
  app.querySelector('[name=filter]')?.addEventListener('change',event=>{category=event.target.value;updateTable();});
  app.querySelector('[name=stock]')?.addEventListener('change',event=>{stockStatus=event.target.value;updateTable();});
}
function stat(name,value) {return '<div class="card stat"><small>'+name+'</small><strong>'+value+'</strong></div>';}
function table(headers,rows,message='No records yet.') {
  return rows.length?'<div class="table-wrap"><table><thead><tr>'+headers.map(title=>'<th scope="col">'+title+'</th>').join('')+'</tr></thead><tbody>'+rows.map(row=>'<tr>'+row.map(cell=>'<td>'+cell+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>':empty(message);
}
function overview() {
  const admin=user.role==='admin';
  const listings=data.listings.filter(item=>admin||item.owner===user.id);
  const metrics=[
    ...(admin?[['Registered industries',data.users.filter(item=>item.role!=='admin').length]]:[]),
    ...(admin||allowed('supplier')?[['Total Material Listings',listings.length]]:[]),
    ...(admin||allowed('consumer')?[['Active Resource Requirements',data.requirements.length]]:[]),
    ...(allowed('consumer')?[['Available Matches',data.availableMatches]]:[]),
    ...(!admin?[['Received Inquiries',data.inquiries.filter(item=>item.recipient===user.id).length],
      ['Sent Inquiries',data.inquiries.filter(item=>item.sender===user.id).length]]:[]),
    ['Active Exchanges',data.exchanges.filter(item=>!closed(item)).length],
    ['Completed Exchanges',data.exchanges.filter(item=>item.status==='Completed').length]
  ];
  return '<section class="banner"><div class="eyebrow">'+(admin?'Platform administration':'Industry dashboard')+'</div><h1>'+esc(user.name)+'</h1><p>'+esc(user.industry)+' &middot; '+esc(user.location)+'</p><div class="actions section">'+(allowed('supplier')?button('Add waste listing','edit-listing','',''):'')+(allowed('consumer')?button('Add material requirement','edit-requirement','',''):'')+button('View exchanges','nav','Exchanges')+'</div></section>'+
    '<div class="grid">'+metrics.map(([key,value])=>stat(key,value)).join('')+'</div><section class="panel section"><h2>Recent exchanges</h2>'+exchangeTable(data.exchanges.slice(0,5))+'</section>';
}
const availabilityLabel = item => item.status==='Available'?'Available':'Unavailable';
const listingBadge = item => item.hidden?pill('Hidden'):
  (item.status==='Available'?pill('Available'):'<span class="pill unavailable">Unavailable</span>')+
    (['Reserved','Exchanged'].includes(item.status)?' <small>'+esc(item.status)+'</small>':'');
function listingPhoto(item,large=false) {
  const style=large?'material-photo material-photo-large':'material-photo';
  if (!item.hasImage) return '<span class="'+style+' material-placeholder" role="img" aria-label="No material photo">&#9638;</span>';
  const src=endpoint('listings/'+item.id+'/image')+'&version='+encodeURIComponent(item.updated||'');
  return '<img class="'+style+'" src="'+esc(src)+'" alt="'+esc(item.material)+' photo" '+(large?'':'loading="lazy"')+' decoding="async">';
}
const materialCell = (item,title,subtitle) => '<div class="material-cell">'+listingPhoto(item)+'<div><strong>'+title+
  '</strong><br><small>'+subtitle+'</small></div></div>';
const contactButton = item => allowed('consumer') && item.owner!==user.id && !item.hidden ?
  button('Contact Seller','contact-seller',item.id) : '';
function relatedMaterials() {
  if (!allowed('consumer') || !data.requirements.length) return '';
  const related=data.listings.filter(item=>item.status==='Available' && !item.hidden && item.owner!==user.id &&
    data.requirements.some(demand=>demand.category===item.category && demand.material.toLowerCase()===item.material.toLowerCase()));
  return '<section class="panel section"><h2>Available listings for your material types</h2>'+
    table(['Material','Supplier','Actions'],related.map(item=>[materialCell(item,esc(item.material),esc(item.category)),
      esc(company(item.owner)), '<div class="actions">'+button('Details','listing',item.id)+contactButton(item)+'</div>']
    ),'No available listings for these material types.')+'</section>';
}
function inventory() {
  const market=page==='Marketplace';
  return heading(market?'Material marketplace':'Material Listings',market?'Browse available industrial by-products and contact suppliers.':'View material specifications, stock and listing status.',!market&&allowed('supplier')?button('Add waste listing','edit-listing','',''):'')+
    '<section class="panel"><div class="row filters">'+input('search',search,'search','placeholder="Search materials or suppliers" aria-label="Search materials or suppliers"')+select('filter',[['','All categories'],...Object.keys(config.families)],category)+(market?'':select('stock',[['','All statuses'],'Available','Unavailable'],stockStatus))+'</div><div id="records">'+inventoryTable()+'</div></section>';
}
function inventoryTable() {
  const market=page==='Marketplace';
  const term=search.toLowerCase();
  const records=data.listings.filter(item=>(market?!item.hidden&&item.status==='Available':user.role==='admin'||item.owner===user.id||(allowed('consumer')&&!item.hidden))&&
    (!category||item.category===category)&&(!stockStatus||availabilityLabel(item)===stockStatus)&&[item.material,item.location,company(item.owner)].join(' ').toLowerCase().includes(term));
  return table(['Material','Industry','Quantity','Price / kg','Status','Actions'],records.map(item=>[
    materialCell(item,esc(item.material)+demo(item),esc(item.category)+' &middot; '+esc(item.state)),esc(company(item.owner))+'<br><small>'+esc(item.location)+'</small>',
    kg(item.kg)+' '+(item.reserved?'<br><small>'+kg(item.reserved)+' reserved</small>':''),rupees(item.price),listingBadge(item),
    '<div class="actions">'+button('Details','listing',item.id)+contactButton(item)+(item.owner===user.id&&!market?button('Edit','edit-listing',item.id)+button(item.availability==='Unavailable'?'Set available':'Set unavailable','availability',item.id)+button('Delete','delete-listing',item.id,'danger'):'')+'</div>'
  ]),'No listings match your filters.');
}
function updateTable() { const records=document.querySelector('#records'); if(records) records.innerHTML=inventoryTable(); }
function requirements() {
  return heading('Material requirements','Record the specifications and quantities your facility needs.',allowed('consumer')?button('Add requirement','edit-requirement','',''):'')+
    '<section class="panel">'+table(['Material','Industry','Demand','Maximum / kg','Frequency','Actions'],data.requirements.map(item=>[
      '<strong>'+esc(item.material)+'</strong>'+demo(item)+'<br><small>'+esc(item.category)+' &middot; '+esc(item.state)+'</small>',esc(company(item.owner)),kg(item.kg),rupees(item.price),esc(item.frequency),'<div class="actions">'+
      (item.owner===user.id?button('Find matches','find',item.id,'')+button('Edit','edit-requirement',item.id)+button('Delete','delete-requirement',item.id,'danger'):button('Details','requirement',item.id))+'</div>'
    ]), 'Add a requirement to find suppliers.')+'</section>'+relatedMaterials();
}
function matchesView() {
  const rows=data.requirements.map(item=>[item.id,item.material+' / '+kg(item.kg)+' / '+item.location]);
  const active=matchList.filter(match=>match.parts.every(part=>byId('listings',part.id)?.status==='Available'));
  return heading('Supplier recommendations','Compare ranked recommendations generated from current stock and your requirement.')+
    '<section class="panel"><div class="row">'+(rows.length?'<label class="field">Requirement'+select('requirement',rows,requirementId)+'</label>'+button('Run matching','run-match','',''):button('Add requirement','edit-requirement','',''))+'</div></section>'+
    '<div class="section">'+(active.length?active.map(matchCard).join(''):empty(requirementId?'No compatible suppliers currently cover this requirement.':'Choose a requirement and run matching.'))+'</div>';
}
function gauge(score) {
  const name=score<=40?'Low Compatibility':score<=70?'Medium Compatibility':'High Compatibility';
  const path='M 15 100 A 85 85 0 0 1 185 100';
  return '<div class="gauge" role="img" aria-label="'+score+'% '+name+'"><svg viewBox="0 0 200 120" aria-hidden="true">'+
    '<path d="'+path+'" pathLength="100" stroke="#ba4240" stroke-dasharray="40 100"/>'+
    '<path d="'+path+'" pathLength="100" stroke="#c58922" stroke-dasharray="0 40 30 100"/>'+
    '<path d="'+path+'" pathLength="100" stroke="#25815a" stroke-dasharray="0 70 30 100"/>'+
    '<line x1="100" y1="100" x2="35" y2="100" style="--needle:'+score*1.8+'deg" class="needle"/>'+
    '<circle cx="100" cy="100" r="5"/><text x="12" y="118">0%</text><text x="164" y="118">100%</text></svg>'+
    '<strong>'+score+'%</strong><span>'+name+'</span></div>';
}
function matchCard(match) {
  const title=match.parts.length===1?esc(match.parts[0].company):new Set(match.parts.map(part=>part.owner)).size+' suppliers / '+match.parts.length+' listings';
  return '<article class="panel match"><div class="split match-header"><div><h3>'+title+'</h3><p>'+kg(match.kg)+' covered &middot; '+
    kg(match.parts.reduce((sum,part)=>sum+part.kg,0))+' available</p><div class="row">'+pill(rupees(match.cost)+' estimated material cost')+
    pill(rupees(match.budgetSavings)+' estimated savings against your maximum budget')+'</div><p class="muted">Potential waste diverted: '+
    kg(match.potentialDiversion)+' if this material would otherwise be disposed of. Freight and processing are excluded from cost estimates.</p></div>'+gauge(match.score)+'</div>'+
    table(['Supplier / Material','Grade','Location','Available','Contribution','Price / kg','Distance',''],match.parts.map(part=>[
      materialCell(byId('listings',part.id),esc(part.company)+demo(part),esc(part.material)),esc(part.grade),esc(part.location),kg(part.kg),
      kg(part.contributed),rupees(part.price),part.km===null?'Unavailable':part.km+' km',
      '<div class="actions">'+button('Details','match-listing',match.id+':'+part.id)+contactButton(byId('listings',part.id))+'</div>'
    ]))+'<ul class="reason">'+match.explanation.map(reason=>'<li>'+esc(reason)+'</li>').join('')+'</ul></article>';
}
const thread = messages => '<div class="thread">'+(messages.length?messages.map(message=>'<div><small>'+
  esc(company(message.sender))+'</small><p>'+esc(message.text)+'</p></div>').join(''):'<small>No messages yet.</small>')+'</div>';
const otherIndustry = item => item.sender===user.id?item.recipient:item.sender;
const acceptedWith = other => data.inquiries.some(item=>otherIndustry(item)===other && item.accepted);
const openWith = other => data.inquiries.some(item=>otherIndustry(item)===other && item.status!=='Closed');
function connections() {
  const peers=data.users.filter(item=>item.id!==user.id && item.role!=='admin');
  return heading('Industry connections','Find another industry and start a conversation.')+'<section class="panel">'+
    table(['Industry','Industry type','Location','Connection',''],peers.map(item=>[
      esc(item.name)+demo(item),esc(item.industry),esc(item.location),pill(acceptedWith(item.id)?'Connected':openWith(item.id)?'Inquiry open':'Available to contact'),
      '<div class="actions">'+button('Send Inquiry','inquire',item.id,'')+(openWith(item.id)?button('View inquiries','nav','Inquiry'):'')+'</div>'
    ]),'No other industries are available yet.')+'</section>';
}
function inquiries() {
  const rows=(items,direction)=>table(['Industry','Contact person','Email address','Status',''],items.map(item=>[
    esc(direction==='Received'?item.industry:company(item.recipient)),esc(item.person),esc(item.email),pill(item.status),button('Open','inquiry',item.id)
  ]),'No '+direction.toLowerCase()+' inquiries.');
  return heading('Inquiry','Send and respond to industry inquiries.',button('Find industries','nav','Connections'))+
    '<section class="panel"><h2>Received</h2>'+rows(data.inquiries.filter(item=>item.recipient===user.id),'Received')+'</section>'+
    '<section class="panel section"><h2>Sent</h2>'+rows(data.inquiries.filter(item=>item.sender===user.id),'Sent')+'</section>';
}
const closed = item => ['Completed','Rejected','Cancelled'].includes(item.status);
function exchangeTable(records) {
  return table(['Material details','Supplier','Consumer','Quantity','Negotiated price / kg','Status',''],records.map(item=>[
    esc(item.material)+demo(item)+(item.terms.quality?'<br><small>'+esc(item.terms.quality)+'</small>':''),esc(company(item.supplier)),esc(company(item.consumer)),
    kg(item.terms.kg),rupees(item.terms.price),pill(item.status),button('Open','exchange',item.id)
  ]));
}
function exchanges() {
  return heading('Exchanges','Negotiate terms, record mutual agreement, and confirm receipt.',user.role!=='admin'?button('Start exchange','start-exchange','',''):'')+
    '<section class="panel">'+exchangeTable(data.exchanges)+'</section>';
}
function industries() {
  return heading('Registered industries','Review industry profiles and the roles they use in the exchange.')+'<section class="panel">'+table(['Industry','Type','Location','Role','Email','Contact'],data.users.map(item=>[
    esc(item.name)+demo(item),esc(item.industry),esc(item.location),pill(item.role),esc(item.email),esc(item.contact)
  ]))+'</section>';
}
function reports() {
  return heading('Listing reports','Review reports and hide listings where appropriate.')+'<section class="panel">'+table(['Material','Reporter','Reason','Status','Actions'],data.reports.map(item=>[
    esc(item.material),esc(company(item.owner)),esc(item.reason),pill(item.status),item.status==='Open'?'<div class="actions">'+button('Dismiss','dismiss',item.id)+button('Hide listing','hide',item.id,'danger')+'</div>':''
  ]))+'</section>';
}
function impactView() {
  const complete=data.exchanges.filter(item=>item.status==='Completed');
  const total=complete.reduce((sum,item)=>sum+item.kg,0);
  const value=complete.reduce((sum,item)=>sum+item.kg*item.price,0);
  const groups={};
  for(const item of complete) groups[item.material]=(groups[item.material]||0)+item.kg;
  return heading('Exchange impact','Review estimated waste diversion and transaction value from completed exchanges.',allowed('consumer')?button('View intelligent matches','nav','Recommendations'):'')+
    '<div class="grid">'+stat('Estimated waste diverted',kg(total))+stat('Recorded material value',rupees(value))+stat('Completed exchanges',complete.length)+'</div>'+
    '<section class="panel section"><h2>Estimated diversion by material</h2><p class="muted">Estimates assume reported material would otherwise be disposed of. Transaction value is quantity multiplied by the agreed unit price.</p>'+
    (total?'<div class="bar-chart">'+Object.entries(groups).map(([name,value])=>'<label>'+esc(name)+'<meter min="0" max="'+total+'" value="'+value+'"></meter>'+kg(value)+'</label>').join('')+'</div>':empty('Complete an exchange to see diversion by material.'))+'</section>';
}
function details(title,content) {
  if(dialog.open) dialog.close();
  dialog.innerHTML='<button class="close secondary" aria-label="Close" data-act="close">&#215;</button><h2>'+title+'</h2>'+content;
  dialog.showModal();
}
const requiredText = (name,value='',max=120) => input(name,value,'text','required maxlength="'+max+'"');
const gradeOf = item => item.grade ?? (item.quality==null?'':item.quality+'%');
function approachComparison() {
  const factory='<path class="approach-solid" fill-rule="evenodd" d="M2 21V9l6 4V8l7 5V2h5v19H2zm3-5v2.5h3V16H5zm6 0v2.5h3V16h-3z"/>';
  const waste='<path d="M5 7h14M9 7V4h6v3m2 0-1 13H8L7 7m4 3v7m2-7v7"/>';
  const disposal='<path class="approach-solid" d="M1 20 5.5 9l5.8 4.5L15 5l8 15z"/>';
  const icon=path=>'<svg viewBox="0 0 24 24" aria-hidden="true">'+path+'</svg>';
  const row=(title,kind,items)=>'<section class="approach-row '+kind+'"><h3>'+title+'</h3><ol>'+
    items.map(([visual,name,note])=>'<li>'+visual+(note?'<span>'+note+'</span>':'<span>'+name+'</span>')+'</li>').join('')+'</ol></section>';
  return '<aside class="approach-illustration" aria-label="Industrial waste approaches">'+
    row('Traditional Approach','traditional',[[icon(factory),'Industry'],[icon(waste),'Industrial Waste'],[icon(disposal),'Disposal']])+
    row('The ReSource Approach','resource',[[icon(factory),'Waste Supplier'],['<strong class="approach-match">ReSource</strong>','ReSource','Intelligent Matching'],[icon(factory),'Resource Consumer']])+'</aside>';
}
function aboutContent(publicPage=false) {
  const cards=[
    ['&#9638;','Reduce disposal','Find a productive use for surplus stock and by-products that would otherwise be discarded.'],
    ['&#8644;','Lower material costs','Compare available quantities, specifications and prices when sourcing inputs for your facility.'],
    ['&#8635;','Keep materials in use','Reuse secondary materials across industries and reduce demand for virgin resources where suitable.']
  ];
  return '<section id="about-resource" class="'+(publicPage?'landing-section about-comparison':'about-workspace')+'">'+
    '<div class="about-copy"><div class="about-intro"><h2>About ReSource</h2>'+
    '<p>ReSource is a materials exchange for industries that generate surplus and industries that can use it as raw material.</p>'+
    '<h3>Why we built it</h3><p>Usable industrial by-products can go to disposal when suppliers cannot find buyers with compatible production needs. ReSource helps industries discover those opportunities by listing available stock, comparing it with buyers\' requirements, and supporting direct inquiries and negotiated exchanges.</p>'+
    '<p>For example, suitable fly ash from power generation can become an input for construction materials.</p></div>'+
    (publicPage?'<h3>Find a use for surplus materials</h3>':'')+
    '<div class="grid about-benefits">'+cards.map(([icon,title,body])=>'<article class="card"><div class="glyph" aria-hidden="true">'+icon+
    '</div><h3>'+title+'</h3><p class="muted">'+body+'</p></article>').join('')+'</div>'+
    '<p class="circular-summary">Each suitable exchange supports a circular economy by keeping useful materials in production for longer.</p></div>'+ (publicPage?approachComparison():'')+
    '</section>';
}
function about() {
  return heading('About Us','How ReSource supports industrial reuse.')+aboutContent();
}
function profileFields(item={},signup=false) {
  const options=industryTypes.slice();
  if (item.industry && !options.includes(item.industry)) options.unshift(item.industry);
  return label('Industry name',requiredText('name',item.name))+
    label('Industry type',select('industry',[['','Select industry type'],...options],item.industry||'',true))+
    label('Location',requiredText('location',item.location))+
    label('Email address',input('email',item.email,'email','required maxlength="120" autocomplete="email"'))+
    (signup?'':label('Contact person',input('contactPerson',item.contactPerson,'text','maxlength="120"'))+
      label('Phone number',input('phone',item.phone,'tel','maxlength="40" autocomplete="tel"')));
}
function profileView() {
  const title=heading('Industry Profile','Update your industry information and contact details.',
    '<div class="actions">'+button('Edit profile','edit-profile','','')+(user.demo?'':button('Delete Profile','delete-profile','','danger'))+'</div>');
  const fields=items=>'<dl class="profile-details">'+items.map(([icon,label,value])=>
    '<div><span class="profile-icon" aria-hidden="true">'+icon+'</span><div><dt>'+label+'</dt><dd>'+esc(value||'Not provided')+'</dd></div></div>').join('')+'</dl>';
  const phone=user.phone || (/^\+?[0-9(). -]+$/.test(user.contact||'') && (user.contact||'').replace(/\D/g,'').length>=7 ? user.contact : '');
  return title+'<div class="profile-grid"><section class="panel profile-panel"><h2>Industry information</h2>'+
    fields([['&#9638;','Industry Name',user.name],['&#9636;','Industry Type',user.industry],['&#9678;','Location',user.location]])+
    '</section><section class="panel profile-panel"><h2>Primary contact</h2>'+
    fields([['&#9675;','Contact Person',user.contactPerson],['&#9993;','Email Address',user.email],['&#9742;','Phone Number',phone]])+
    '</section></div>';
}
function auth(mode) {
  const signup=mode==='signup';
  const fields=signup?profileFields({},true):label('Email address',input('email','','email','required autocomplete="email" maxlength="120"'));
  const password=input('password','','password','required maxlength="128" '+(signup?'autocomplete="new-password" minlength="8" aria-describedby="password-hint"':'autocomplete="current-password"'));
  const element=form(signup?'Sign Up':'Sign In',fields+label('Password',password,true)+
    (signup?'<p id="password-hint" class="full muted" aria-live="polite">Use at least 8 characters.</p>':''),signup?'Sign Up':'Sign In',async body=>{
      user=await api(mode,'POST',body);
      page='Overview';
      if(user.roleRequired) render();
      else await refresh();
      return 'Signed in as '+user.name+'.';
    });
  if(signup) element.elements.password.addEventListener('input',event=>{
    const short=event.target.value.length<8 || !event.target.value.trim();
    event.target.setCustomValidity(short?'Password must contain at least 8 characters and cannot be blank.':'');
    const hint=element.querySelector('#password-hint');
    hint.textContent=short?'Password must contain at least 8 characters and cannot be blank.':'Password length requirement met.';
    hint.className='full '+(short?'error':'muted');
  });
}
function editMaterial(listing,recordId) {
  const collection=listing?'listings':'requirements';
  const item=byId(collection,recordId)||{};
  const group=item.category||'';
  const materials=(family,value)=>family==='Other'?requiredText('material',value):
    select('material',[['','Select material type'],...(config.families[family]||[])],value||'',true);
  const fields=label(listing?'Material category':'Required material category',select('category',[['','Select category'],...Object.keys(config.families)],group,true))+
    '<div id="material-field">'+label(listing?'Material type':'Required material type',materials(group,item.material))+'</div>'+
    label(listing?'Available quantity':'Required quantity',input('quantity',item.kg,'number','required min="0.001" step="0.001" inputmode="decimal"'))+
    label('Quantity unit',select('unit',['kg','tonnes'],'kg',true))+
    label(listing?'Quality / grade':'Required quality / grade',requiredText('grade',gradeOf(item),80))+
    label(listing?'Expected price (INR/kg)':'Maximum expected price (INR/kg)',input('price',item.price,'number','required min="0" step="any" inputmode="decimal"'))+
    label(listing?'Location':'Preferred location',input('location',item.location||user.location,'text','required list="cities" maxlength="120"')+
      '<datalist id="cities">'+config.cities.map(city=>'<option value="'+esc(city)+'">').join('')+'</datalist>')+
    (listing?label('Product description',area('description',item.description,'maxlength="1200" placeholder="Describe the properties, composition, condition and quality."'),true):
      label('Additional requirements',area('additional',item.additional,'maxlength="1200"'),true))+
    label('Physical state',select('state',[['','Unspecified'],'Solid','Liquid','Gas'],item.state||''))+
    label(listing?'Availability frequency':'Delivery frequency',select('frequency',[['','Unspecified'],...config.frequencies],item.frequency||''))+
    label('Composition tags (comma separated)',input('tags',item.tags?.join(', '),'text','maxlength="300"'))+
    (listing?label('Listing status',select('availability',['Available','Unavailable',...(['Reserved','Exchanged'].includes(item.availability||item.status)?[item.availability||item.status]:[])],item.availability||item.status||'Available',true))+
      label('Image upload',input('file','','file','accept=".jpg,.jpeg,.png,.webp,image/png,image/jpeg,image/webp"'))+
      (item.attachment?label('Remove existing attachment',input('removeFile','','checkbox'),true):''):'');
  const element=form((recordId?'Edit ':'Add ')+(listing?'material listing':'resource requirement'),fields,'Save',async body=>{
    const file=body.file;
    delete body.file;
    if(body.removeFile!==undefined) body.file=null;
    delete body.removeFile;
    if(file?.size) {
      if(file.size>1048576) throw new Error('Image must be under 1 MB.');
      const bytes=new Uint8Array(await file.arrayBuffer());
      let binary='';
      for(let offset=0;offset<bytes.length;offset+=8192) binary+=String.fromCharCode(...bytes.subarray(offset,offset+8192));
      const suffix=file.name.toLowerCase().split('.').pop();
      const type=file.type||{jpg:'image/jpeg',jpeg:'image/jpeg',png:'image/png',webp:'image/webp'}[suffix];
      body.file={name:file.name,type,data:btoa(binary)};
    }
    await api(collection+(recordId?'/'+recordId:''),recordId?'PUT':'POST',body);
    matchList=[]; requirementId=undefined;
    await refresh();
  });
  element.elements.category.addEventListener('change',event=>{
    element.querySelector('#material-field').innerHTML=label(listing?'Material type':'Required material type',materials(event.target.value));
  });
}
function listingDetails(item, suggestedQuantity) {
  if (!item) throw new Error('This listing changed. Refresh the page and run matching again.');
  const interested=data.inquiries.filter(entry=>entry.recipient===user.id && entry.status!=='Closed');
  let actions=contactButton(item);
  if(item.owner!==user.id && user.role!=='admin' && !item.hidden) {
    actions+=openWith(item.owner)?button('View inquiries','nav','Inquiry'):button('Send inquiry','inquire',item.owner,'');
    if(allowed('consumer') && acceptedWith(item.owner) && item.status==='Available') {
      actions+=button('Start exchange','request',item.id+(suggestedQuantity?':'+suggestedQuantity:''),'');
    }
    actions+=button('Report listing','report',item.id);
  }
  details(esc(item.material)+demo(item),
    '<p>'+esc(company(item.owner))+' &middot; '+esc(item.location)+'</p><p>'+listingBadge(item)+' '+kg(item.kg)+' &middot; '+rupees(item.price)+' / kg</p>'+
    listingPhoto(item,true)+'<dl class="specs"><div><dt>Quality / grade</dt><dd>'+esc(gradeOf(item))+'</dd></div><div><dt>Product description</dt><dd>'+esc(item.description)+'</dd></div></dl>'+
    (item.attachment?'<p><a href="'+esc(endpoint('listings/'+item.id+'/file'))+'">Download '+esc(item.attachment)+'</a></p>':'')+
    (item.owner===user.id?'<p class="muted">'+interested.length+' open industry inquiries</p>':'')+'<div class="actions">'+actions+'</div>');
}
async function sellerContact(listingId) {
  const seller=await api('listings/'+listingId+'/contact');
  const identity=[['Industry Name',esc(seller.name)],['Contact Person',esc(seller.contactPerson||'Not provided')],
    ['Email Address','<a href="mailto:'+esc(encodeURIComponent(seller.email).replace(/%40/g,'@'))+'">'+esc(seller.email)+'</a>'],
    ['Phone Number',seller.phone?'<a href="tel:'+esc(seller.phone.dial)+'">'+esc(seller.phone.display)+'</a>':'Not provided'],
    ['Industry Location',esc(seller.location)]];
  details('Contact Seller','<dl class="specs contact-specs">'+identity.map(([title,value])=>'<div><dt>'+title+
    '</dt><dd>'+value+'</dd></div>').join('')+'</dl>');
}
async function inquiryForm(recipient) {
  const target=await api('inquiries/'+recipient+'/recipient');
  const fields=[['Industry / Company Name',target.name],['Contact Person Name',target.person],
    ['Email Address',target.email],['Phone Number',target.phone]].map(([title,value])=>
      '<label class="field"><span>'+title+'</span><input type="text" value="'+esc(value||'Not provided')+'" readonly></label>').join('');
  form('Send inquiry to '+esc(target.name),fields+
    label('Inquiry message',area('text','','maxlength="1500"'),true),'Send Inquiry',async body=>{
      await api('inquiries','POST',{text:body.text,recipient}); await refresh(); goto('Inquiry'); return 'Inquiry sent.';
    });
}
function inquiryDetails(item) {
  const recipient=item.recipient===user.id;
  const canRespond=item.status!=='Closed' && (recipient||item.status==='Responded');
  details('Inquiry with '+esc(company(otherIndustry(item))),'<p>'+pill(item.status)+'</p>'+
    '<p>'+esc(item.industry)+' &middot; '+esc(item.person)+' &middot; '+esc(item.email)+'</p>'+
    (item.text?'<p class="message-text">'+esc(item.text)+'</p>':'')+thread(item.messages)+'<div class="actions">'+
    (canRespond?button('Respond','respond-inquiry',item.id,''):'')+
    (recipient&&!item.accepted&&item.status!=='Closed'?button('Accept inquiry','accept-inquiry',item.id):'')+
    (item.status!=='Closed'?button('Close inquiry','close-inquiry',item.id,'danger'):'')+'</div>');
}
function exchangeDetails(item) {
  const participant=[item.consumer,item.supplier].includes(user.id);
  const actions=[];
  if(participant && !closed(item)) {
    actions.push(button('Send message','exchange-message',item.id));
    if(['Negotiation','Agreement Pending'].includes(item.status)) {
      actions.push(button('Revise terms','negotiate',item.id));
      if(!item.agreedByViewer) actions.push(button('Agree to these terms','agree-exchange',item.id,''));
    }
    if(item.status==='Agreed' && item.consumer===user.id) actions.push(button('Confirm receipt','receipt',item.id,''));
    actions.push(button('Cancel exchange','cancel-exchange',item.id,'danger'));
  }
  const terms=item.terms;
  const specs=[['Quantity',kg(terms.kg)],['Negotiated price per kg',rupees(terms.price)],['Material quality',terms.quality],
    ['Transportation arrangements',terms.transport],['Other terms',terms.other]];

  details(esc(item.material)+' exchange','<p>'+esc(company(item.supplier))+' &rarr; '+esc(company(item.consumer))+'</p><p>'+pill(item.status)+'</p>'+
    '<dl class="specs">'+specs.filter(([,value])=>value).map(([key,value])=>'<div><dt>'+key+'</dt><dd>'+esc(value)+'</dd></div>').join('')+'</dl>'+
    (participant?thread(item.messages):'')+'<div class="actions">'+actions.join('')+'</div>');
  dialog.dataset.exchangeId=item.id;
}
function textForm(title,field,route,success,key='text') {
  form(title,label(field,area(key),true),'Send',async body=>{
    await api(route,'POST',body); await refresh(); return success;
  });
}
function startExchange() {
  const options=[];
  for(const item of data.listings.filter(item=>item.status==='Available' && !item.hidden)) {
    if(item.owner!==user.id && allowed('consumer') && acceptedWith(item.owner)) {
      options.push([item.id+':'+user.id,item.material+' from '+company(item.owner)]);
    }
    if(item.owner===user.id && allowed('supplier')) {
      for(const peer of data.users.filter(entry=>entry.id!==user.id && ['consumer','both'].includes(entry.role) && acceptedWith(entry.id))) {
        options.push([item.id+':'+peer.id,item.material+' to '+peer.name]);
      }
    }
  }
  if(!options.length) return details('Start exchange','<p>Start a conversation first. An accepted inquiry and available stock are required to start negotiation.</p>'+
    button('Find industries','nav','Connections'));
  form('Start exchange',label('Material and trading partner',select('partner',[['','Select material and trading partner'],...options],'',true),true),
    'Continue',async body=>body.partner,selection=>{
      const [listing,consumer]=selection.split(':');
      termsForm({listing:byId('listings',listing),consumer});
    });
}
function termsForm({listing,consumer,exchange,quantity}) {
  const values=exchange?.terms||{kg:quantity||Math.max(0,listing.kg-(listing.reserved||0)),price:listing.price,quality:gradeOf(listing)};
  form(exchange?'Revise exchange terms':'Start negotiation',
    label('Material quantity (kg)',input('kg',values.kg,'number','required min="0.001" step="0.001" inputmode="decimal"'))+
    label('Final price (INR/kg)',input('price',values.price,'number','required min="0" step="any" inputmode="decimal"'))+
    label('Material quality',requiredText('quality',values.quality),true)+


    label('Other exchange terms',area('other',values.other,'maxlength="1200"'),true),
    exchange?'Save revised terms':'Start negotiation',async body=>{
      await api(exchange?'exchanges/'+exchange.id+'/terms':'exchanges','POST',
        exchange?{...body,version:exchange.version}:{...body,listing:listing.id,consumer});
      await refresh(); goto('Exchanges');
    });
}

async function runMatches(id) {
  const result=await api('requirements/'+id+'/matches','POST');
  data=await api('workspace');
  requirementId=id;
  matchList=result;
  goto('Recommendations');
}
async function action(act,id) {
  switch(act) {
    case 'close': return dialog.close();
    case 'nav': if(dialog.open) dialog.close(); return goto(id);
    case 'login': case 'signup': return auth(act);
    case 'role':
      user=await api('role','POST',{role:id}); page='Overview'; return refresh();
    case 'demo': return form('Explore ReSource demo',label('Demo workspace',select('role',[['buyer','Consumer'],['supplier','Supplier'],['supplier2','Supplier (Oragadam)'],['supplier3','Supplier (Chengalpattu)'],['admin','Administrator']],'buyer',true),true),'Open demo',async body=>{
      user=await api('demo','POST',body); page='Overview'; if(user.roleRequired) render(); else await refresh();
    });
    case 'logout':
      await api('logout','POST'); user=data=null; matchList=[]; requirementId=undefined; goto('Overview'); return;
    case 'delete-profile': return form('Delete Your Profile?',
      '<p class="full">Are you sure you want to delete your profile? This action cannot be undone.</p>','Yes, Delete Profile',async()=>{
        await api('profile','DELETE',{confirm:true});
        user=data=null; matchList=[]; requirementId=undefined; goto('Overview');
        return 'Your profile has been deleted.';
      },notify,button('Cancel','close'));
    case 'edit-profile': return form('Edit industry profile',profileFields(user),'Save profile',async body=>{
      user=await api('profile','PUT',body); await refresh();
    });
    case 'edit-listing': return editMaterial(true,id);
    case 'edit-requirement': return editMaterial(false,id);
    case 'delete-listing': case 'delete-requirement': {
      const type=act==='delete-listing'?'listings':'requirements';
      return form('Delete '+esc(byId(type,id).material)+'?', '<p class="full">This permanently removes the record from your workspace.</p>','Delete',async()=>{
        await api(type+'/'+id,'DELETE'); matchList=[]; requirementId=undefined; await refresh(); return 'Record deleted.';
      });
    }
    case 'availability': {
      const item=byId('listings',id);
      const availability=item.availability==='Unavailable'?'Available':'Unavailable';
      await api('listings/'+id+'/availability','PUT',{availability});
      await refresh(); return notify('Listing availability updated.');
    }
    case 'contact-seller': return sellerContact(id);
    case 'listing': return listingDetails(byId('listings',id));
    case 'requirement': {
      const item=byId('requirements',id);
      return details(esc(item.material),'<p>'+esc(item.location)+' &middot; '+kg(item.kg)+' &middot; '+esc(gradeOf(item))+'</p><p>'+esc(item.additional)+'</p>');
    }
    case 'find': return runMatches(id);
    case 'run-match': return runMatches(document.querySelector('select[name=requirement]').value);
    case 'report': return textForm('Report listing','Reason','listings/'+id+'/report','Report sent to the administrator.','reason');
    case 'inquire': return inquiryForm(id);
    case 'inquiry': return inquiryDetails(byId('inquiries',id));
    case 'respond-inquiry': return textForm('Respond to inquiry','Response','inquiries/'+id+'/respond','Response sent.');
    case 'accept-inquiry': case 'close-inquiry':
      await api('inquiries/'+id+(act==='accept-inquiry'?'/respond':'/close'),'POST',{accept:act==='accept-inquiry'});
      dialog.close(); await refresh(); return notify('Inquiry updated.');
    case 'exchange-message': return textForm('Send exchange message','Message','exchanges/'+id+'/message','Message sent.');
    case 'exchange': return exchangeDetails(byId('exchanges',id));
    case 'match-listing': {
      const [matchId,listingId]=id.split(':');
      const part=matchList.find(match=>match.id===matchId)?.parts.find(item=>item.id===listingId);
      return listingDetails(byId('listings',listingId),part?.contributed);
    }
    case 'request': {
      const [listing,quantity]=id.split(':');
      return termsForm({listing:byId('listings',listing),consumer:user.id,quantity:Number(quantity)});
    }
    case 'start-exchange': return startExchange();
    case 'negotiate': return termsForm({exchange:byId('exchanges',id)});

    case 'agree-exchange': case 'receipt': case 'cancel-exchange': {
      const item=byId('exchanges',id);
      const [route,title,message]=({
        'agree-exchange':['agree','Agree to the current terms?','Both industries must agree to these same terms before the exchange can proceed.'],
        receipt:['receipt','Confirm material receipt?','Confirm that your industry received the material. This completes the exchange.'],
        'cancel-exchange':['cancel','Cancel this exchange?','Any reserved stock will be released.']
      })[act];
      return form(title,'<p class="full">'+message+'</p>','Confirm',async()=>{
        await api('exchanges/'+id+'/'+route,'POST',{version:item.version}); await refresh();
      });
    }
    case 'dismiss': case 'hide': return form(act==='hide'?'Hide this listing?':'Dismiss this report?',
      '<p class="full">Confirm your moderation decision.</p>','Confirm',async()=>{
        await api('reports/'+id,'POST',{status:act==='hide'?'Listing hidden':'Dismissed'}); await refresh();
      });
  }
}
document.addEventListener('click',async event=>{
  const target=event.target.closest('[data-act]');
  if(!target) return;
  target.disabled=true;
  try { await action(target.dataset.act,target.dataset.id); }
  catch(error) { notify(error.message); }
  finally {target.disabled=false;}
});
async function refreshWorkspace() {
  if (!user || user.roleRequired || (dialog.open && !dialog.dataset.exchangeId) || document.hidden || document.activeElement?.matches('input,select,textarea')) return;
  try {
    const viewer=user.id;
    const next=await api('workspace');
    if (user?.id!==viewer || user.roleRequired || (dialog.open && !dialog.dataset.exchangeId) || document.activeElement?.matches('input,select,textarea') ||
        JSON.stringify(next)===JSON.stringify(data)) return;
    const focus=document.activeElement?.dataset;
    const openExchange=dialog.open ? dialog.dataset.exchangeId : undefined;
    const previous=openExchange && byId('exchanges',openExchange);
    data=next;
    render();
    if (openExchange) {
      const updated=byId('exchanges',openExchange);
      if (!updated) dialog.close();
      else if (JSON.stringify(previous)!==JSON.stringify(updated)) exchangeDetails(updated);
      return;
    }
    if (focus?.act) [...app.querySelectorAll('[data-act]')].find(element=>element.dataset.act===focus.act &&
      element.dataset.id===focus.id)?.focus({preventScroll:true});
  } catch {
    // Keep the last loaded dashboard while the connection is unavailable.
  }
}
landing();
try {
  config=await api('config');
  try {
    user=await api('me');
    if(user.roleRequired) render(); else await refresh();
  } catch(error) { if(error.status!==401) throw error; landing(); }
} catch(error) { loadError=error.message; landing(); }
setInterval(refreshWorkspace,12000);









