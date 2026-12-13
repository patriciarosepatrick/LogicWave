import {check, hash, now} from './domain.js';
import {exchangeClosed, hasReservation, normalizeExchange} from './trade.js';

export async function deleteAccount(db,user,statusOf) {
  check(!user.demo,'The shared demo account cannot be deleted.',403);
  const listings=(await db.list('listings')).filter(item=>item.owner===user.id);
  const listingIds=new Set(listings.map(item=>item.id));
  const demands=(await db.list('requirements')).filter(item=>item.owner===user.id);
  const demandIds=new Set(demands.map(item=>item.id));

  for (const record of await db.list('exchanges')) {
    if (record.supplier!==user.id && record.consumer!==user.id) continue;
    const exchange=normalizeExchange(record);
    const removeListing=listingIds.has(exchange.listing);
    if (!removeListing && hasReservation(exchange.status)) {
      const listing=await db.get('listings',exchange.listing);
      if (listing) {
        listing.reserved=Math.max(0,Math.round(((listing.reserved||0)-exchange.kg)*1000)/1000);
        listing.status=statusOf(listing);
        await db.save('listings',listing);
      }
    }
    if (!exchangeClosed(exchange)) {
      exchange.status='Cancelled';
      exchange.history.push({status:'Cancelled',at:now()});
    }
    // Preserve the surviving party's structured trade history without profile or message data.
    const {terms,dispatch,deliveryUpdate,...recordData}=exchange;
    await db.save('exchanges',{...recordData,terms:{kg:terms.kg,price:terms.price,quality:terms.quality,transport:'',other:''},
      supplier:exchange.supplier===user.id?null:exchange.supplier,consumer:exchange.consumer===user.id?null:exchange.consumer,
      listing:removeListing?null:exchange.listing,messages:[],approvals:[]});
  }

  for (const item of await db.list('matches')) {
    if (demandIds.has(item.requirement) || item.parts.some(part=>listingIds.has(part.id))) await db.remove('matches',item.id);
  }
  const removeWhere = async (kind, predicate) => {
    for (const item of await db.list(kind)) if (predicate(item)) await db.remove(kind,item.id);
  };
  await removeWhere('reports',item=>item.owner===user.id || listingIds.has(item.listing));
  await removeWhere('connections',item=>item.supplier===user.id || item.consumer===user.id);
  await removeWhere('inquiries',item=>item.sender===user.id || item.recipient===user.id);
  await removeWhere('sessions',item=>item.user===user.id);
  for (const item of listings) await db.remove('listings',item.id);
  for (const item of demands) await db.remove('requirements',item.id);
  await db.remove('limits',hash(user.email));
  await db.remove('users',user.id);
}
