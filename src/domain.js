import { randomBytes, randomUUID, scryptSync, timingSafeEqual, createHash } from 'node:crypto';
import { cities, families, frequencies } from './matching.js';

export const id = randomUUID;
export const now = () => new Date().toISOString();
export const hash = (value) => createHash('sha256').update(value).digest('hex');
export const token = () => randomBytes(32).toString('hex');
export const passwordHash = (value, salt = randomBytes(16).toString('hex')) => salt+':'+scryptSync(value,salt,64).toString('hex');
export function verify(value, stored) {
  return timingSafeEqual(Buffer.from(passwordHash(value,stored.split(':')[0])),Buffer.from(stored));
}
export function check(condition, message, status = 400) {
  if (!condition) throw Object.assign(new Error(message), {status});
}
export function string(value, label, max = 120, optional = false) {
  check(typeof value === 'string' && value.trim().length <= max && (optional || value.trim()), label+' is required or exceeds '+max+' characters.');
  return value.trim();
}
export function number(value, label, min, max) {
  const parsed = typeof value === 'number' || (typeof value === 'string' && value.trim()) ? Number(value) : NaN;
  check(Number.isFinite(parsed) && parsed >= min && parsed <= max, label+' must be between '+min+' and '+max+'.');
  return parsed;
}
const choice = (value, label, options) => {
  check(options.includes(value), 'Select a valid '+label+'.');
  return value;
};
export const publicUser = ({ password, ...user }) => user;
export const industryTypes = [
  'Textile and Garments','Food and Beverage','Automobile and Automotive','Chemical and Petrochemical',
  'Pharmaceutical','Plastic and Polymer','Paper and Pulp','Metal and Steel','Construction and Building Materials',
  'Electronics and Electrical','Agriculture and Fertilizers','Cement and Ceramics','Packaging','Oil and Gas',
  'Power and Energy','Mining and Minerals','Leather and Footwear','Glass Manufacturing','Furniture and Wood','Other Industries'
];
export const roles = ['supplier','consumer','both'];
export const industryRole = value => choice(value,'role',roles);
export function emailAddress(value) {
  const email = string(value,'Email address').toLowerCase();
  check(/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email),'Enter a valid email address.');
  return email;
}
export const imageTypes=['image/jpeg','image/png','image/webp'];
export function phoneNumber(value) {
  const text=String(value ?? '').trim();
  const digits=text.replace(/[^0-9]/g,'');
  return /^\+?[0-9(). -]+$/.test(text) && digits.length>=7 && digits.length<=15 ?
    {display:text,dial:(text.startsWith('+')?'+':'')+digits} : null;
}
export function profile(body, previous) {
  const industry = string(body.industry,'Industry type');
  check(industryTypes.includes(industry) || industry===previous?.industry,'Select an industry type from the dropdown.');
  const phone=string(body.phone ?? previous?.phone ?? '','Phone number',40,true);
  check(!phone || phoneNumber(phone),'Enter a phone number with 7 to 15 digits.');
  return { name:string(body.name,'Industry name'), industry, location:string(body.location,'Location'),phone,
    email:emailAddress(body.email), contact:string(body.contact ?? previous?.contact ?? '','Contact details',120,true),
    contactPerson:string(body.contactPerson ?? previous?.contactPerson ?? '','Contact person',120,true) };
}
export function account(body) {
  const password = body.password;
  check(typeof password==='string' && password.length>=8 && password.length<=128 && password.trim(),
    'Use a password with at least 8 characters (maximum 128).');
  return {...profile(body),password:passwordHash(password)};
}
export function material(body, listing, previous) {
  const category = choice(body.category,'category',Object.keys(families));
  const material = category==='Other' ? string(body.material,'Material type') : choice(body.material,'material',families[category]);
  const location = string(body.location,'Location');
  const city = Object.keys(cities).find(name=>name.toLowerCase()===location.toLowerCase());
  const coordinates = previous?.location===location && previous.coordinates ? previous.coordinates : city ? cities[city] : null;
  const kg = Math.round(number(body.quantity,'Quantity',0.001,100000000)*(choice(body.unit,'unit',['kg','tonnes'])==='tonnes'?1000:1)*1000)/1000;
  const tags = string(body.tags ?? previous?.tags?.join(', ') ?? '','Composition',300,true).toLowerCase().split(',').map(item=>item.trim()).filter(Boolean);
  const grade = string(String(body.grade ?? body.quality ?? ''),'Quality or grade',80);
  const numericGrade = /^\d+(?:\.\d+)?%?$/.test(grade);
  const quality = numericGrade ? number(grade.replace('%',''),'Quality percentage',0,100) : null;
  const base = { category, material, location, coordinates, kg, tags, grade, quality,
    state:body.state ? choice(body.state,'physical state',['Solid','Liquid','Gas']) : '',
    frequency:body.frequency ? choice(body.frequency,'frequency',Object.keys(frequencies)) : '',
    price:number(body.price,'Price per kg',0,10000000) };
  if (!listing) return {...base,additional:string(body.additional ?? '','Additional requirements',1200,true)};
  return {...base, description:string(body.description ?? previous?.description ?? '','Product description',1200,true),
    availability:choice(body.availability || previous?.availability || 'Available','listing status',['Available','Unavailable','Reserved','Exchanged']) };
}
export function attachment(file) {
  if (!file) return null;
  const { type, data } = file;
  const name = string(file.name,'Filename');
  check([...imageTypes,'application/pdf'].includes(type),'Upload PNG, JPEG, WebP or PDF.');
  check(typeof data==='string' && data.length<=1400000 && /^[A-Za-z0-9+/]+={0,2}$/.test(data),'Attachment must be under 1 MB.');
  const bytes=Buffer.from(data,'base64');
  const signatures={'image/png':'89504e470d0a1a0a','image/jpeg':'ffd8ff','image/webp':'52494646','application/pdf':'255044462d'};
  check(bytes.toString('hex',0,8).startsWith(signatures[type]) && (type!=='image/webp'||bytes.toString('ascii',8,12)==='WEBP'),'Attachment content does not match its file type.');
  return { name,type,data };
}




