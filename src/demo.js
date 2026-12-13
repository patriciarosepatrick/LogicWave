import {passwordHash} from './domain.js';
import {cities} from './matching.js';
export async function seed(db) {
  if (await db.get('settings','demo-v1')) return;
  const accounts = [
    ['buyer','Meridian Building Products','consumer','Chennai','Construction materials'],
    ['supplier','GreenKiln Industries','supplier','Sriperumbudur','Mineral processing'],
    ['supplier2','Foundry Loop Metals','supplier','Oragadam','Metal manufacturing'],
    ['supplier3','Kaveri Industrial Recovery','supplier','Chengalpattu','Resource recovery'],
    ['admin','ReSource Administration','admin','Chennai','Platform operations']
  ];
  for (const [id,name,role,location,industry] of accounts) await db.save('users',{id:'demo-'+id,name,role,location,industry,demo:true,email:id+'@demo.resource.test',contact:'Demo account',password:passwordHash('ResourceDemo2026!')});
  const common = {demo:true,category:'Minerals',material:'Fly ash',state:'Solid',quality:90,tags:['class f','low carbon'],frequency:'Weekly'};
  for (const [suffix,owner,location,kg,price] of [
    ['1','supplier','Sriperumbudur',12000,1.65],['2','supplier2','Oragadam',6500,1.3],['3','supplier3','Chengalpattu',4800,1.45]
  ]) await db.save('listings',{...common,id:'demo-listing-'+suffix,owner:'demo-'+owner,location,coordinates:cities[location],kg,price,status:'Available',description:'Demo industrial by-product. Illustrative composition and pricing.'});
  await db.save('requirements',{...common,id:'demo-requirement',owner:'demo-buyer',location:'Chennai',coordinates:cities.Chennai,kg:10000,price:2.2,quality:80,tags:['class f']});
  await db.save('settings',{id:'demo-v1'});
}
