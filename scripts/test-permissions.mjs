// Uji murni aturan hak akses custom (mirror src/lib/auth/permissions.ts)
const KEYS=["users.manage","locations.manage","announcements.manage","export.data","certificates.manage","review.leave","review.logbook","qr.generate","calendar.manage","classes.manage","attendance.view"];
function eff(role,custom){ if(role==="owner"||role==="root")return[...KEYS];
 const s=new Set(role==="admin"?KEYS:role==="pembimbing"?["review.leave","review.logbook","qr.generate","certificates.manage"]:[]);
 if(custom)for(const k of KEYS){if(custom[k]===true)s.add(k);if(custom[k]===false)s.delete(k);} return[...s];}
let pass=0; const ok=(n,c)=>{console.log(c?"PASS":"FAIL",n); if(c)pass++; else process.exitCode=1;};
ok("admin default penuh",eff("admin",null).length===KEYS.length);
ok("admin dicabut export",!eff("admin",{"export.data":false}).includes("export.data"));
ok("pembimbing default review",eff("pembimbing",null).includes("review.leave"));
ok("pembimbing diberi export",eff("pembimbing",{"export.data":true}).includes("export.data"));
ok("siswa default kosong",eff("siswa",null).length===0);
ok("siswa diberi qr",eff("siswa",{"qr.generate":true}).includes("qr.generate"));
ok("owner tak bisa dicabut",eff("owner",{"users.manage":false}).includes("users.manage"));
ok("root tak bisa dicabut",eff("root",{"users.manage":false}).length===KEYS.length);
console.log(`${pass}/8`);
