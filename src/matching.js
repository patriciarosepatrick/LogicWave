export const families = {
  'Metals': ['Aluminium scrap','Steel scrap','Copper scrap'],
  'Minerals': ['Fly ash','Foundry sand','Gypsum'],
  'Polymers': ['HDPE flakes','PET flakes','PP regrind'],
  'Organics': ['Rice husk','Wood chips','Bagasse'],
  'Water': ['Treated process water'],
  'Other': ['Custom material']
};

export const cities = {
  Chennai:[13.0827,80.2707], Sriperumbudur:[12.9675,79.9418], Oragadam:[12.843,79.938],
  Chengalpattu:[12.692,79.976], Coimbatore:[11.0168,76.9558], Bengaluru:[12.9716,77.5946],
  Hosur:[12.74,77.83], Mumbai:[19.076,72.8777], Pune:[18.52,73.857], Hyderabad:[17.385,78.487]
};
export const frequencies = { Once:0, Monthly:1, Weekly:2, Daily:3 };
export const distance = (a,b) => {
  if (!a || !b) return null;
  const radians = Math.PI / 180;
  const lat = (b[0] - a[0]) * radians, lon = (b[1] - a[1]) * radians;
  const h = Math.sin(lat/2)**2 + Math.cos(a[0]*radians)*Math.cos(b[0]*radians)*Math.sin(lon/2)**2;
  return Math.round(6371 * 2 * Math.asin(Math.sqrt(Math.min(1,h))) * 1.25);
};

const normalized = value => String(value ?? '').trim().toLowerCase().replace(/\s+/g,' ');
const tokens = value => new Set(normalized(value).match(/[a-z0-9]+/g)?.filter(word=>word.length>2 &&
  !['the','and','for','with','from','must','should','material','required'].includes(word)) || []);
const numericQuality = record => typeof record.quality==='number' ? record.quality : null;

function gradeFits(item, requirement) {
  const minimum = numericQuality(requirement);
  const quality = numericQuality(item);
  if (minimum!==null) return quality!==null && quality>=minimum;
  return normalized(item.grade ?? item.quality)===normalized(requirement.grade ?? requirement.quality);
}

export function recommend(requirement, listings, users) {
  const companies = new Map(users.map(user => [user.id,user]));
  const requestedWords = tokens(requirement.additional);
  const candidates = listings.filter(item => (
    !item.hidden && item.status === 'Available' && item.kg > 0 && item.owner !== requirement.owner &&
    item.category === requirement.category && normalized(item.material) === normalized(requirement.material) &&
    (!requirement.state || item.state === requirement.state) && gradeFits(item,requirement) &&
    item.price <= requirement.price && (!requirement.frequency || frequencies[item.frequency] >= frequencies[requirement.frequency]) &&
    (requirement.tags || []).every(tag => (item.tags || []).includes(tag))
  )).map(item => {
    const km = normalized(requirement.location)===normalized(item.location) ? 0 : distance(requirement.coordinates, item.coordinates);
    const availableWords = tokens([item.description,item.grade,...(item.tags || [])].join(' '));
    const overlap = requestedWords.size ? [...requestedWords].filter(word=>availableWords.has(word)).length/requestedWords.size : null;
    const quality = numericQuality(item);
    const points = 20 + (km === null ? 5 : 25*Math.max(0,1-km/500)) +
      20*(requirement.price ? 1-item.price/requirement.price : 1) +
      (quality===null ? 15 : 15*quality/100) + 10*(overlap ?? 0.65);
    return { id:item.id, company:companies.get(item.owner)?.name, demo:item.demo, owner:item.owner, material:item.material,
      location:item.location, kg:item.kg, price:item.price, km, grade:item.grade ?? item.quality+'%', points, overlap };
  }).sort((a,b) => b.points-a.points || a.id.localeCompare(b.id));
  const result = [];
  const add = parts => {
    const score = Math.round(10+parts.reduce((sum, part) => sum+part.points*part.contributed/requirement.kg,0));
    const cost = parts.reduce((sum,part) => sum+part.price*part.contributed,0);
    result.push({ parts, score, kg:requirement.kg, cost, budgetSavings:Math.max(0,requirement.price*requirement.kg-cost),
      potentialDiversion:requirement.kg,
      explanation:['Same material category and type. Listed grade and unit price meet the requirement.',
        parts.length===1 ? 'This listing covers the requested quantity.' : 'The listed contributions cover the requested quantity.',
        requestedWords.size ? 'Description relevance reflects wording shared with the additional requirements. Confirm detailed specifications with the supplier.' : 'No additional description criteria were provided.',
        parts.some(part=>part.km===null)?'Distance is unavailable for some locations.':'Distance uses the reported location or an approximate route between known cities.'] });
  };
  for (const item of candidates) if (item.kg >= requirement.kg) add([{...item,contributed:requirement.kg}]);
  const partial = candidates.filter(item=>item.kg<requirement.kg);
  const signatures = new Set();
  for (const first of partial) {
    const parts = [];
    let remaining = requirement.kg;
    for (const item of [first,...partial.filter(other=>other.id!==first.id)]) {
      const contributed = Math.min(remaining,item.kg);
      parts.push({...item,contributed});
      remaining = Math.round((remaining - contributed)*1000)/1000;
      if (remaining <= 0.000001) {
        const key = parts.map(part=>part.id+':'+part.contributed.toFixed(3)).sort().join('/');
        if (!signatures.has(key)) { signatures.add(key); add(parts); }
        break;
      }
    }
  }
  return result.sort((a,b)=>b.score-a.score || a.cost-b.cost).slice(0,30);
}


