import assert from "node:assert/strict";
for (const host of ["www.fixmydoor.ca","fixmydoor-staging-staging.up.railway.app"]){
 const r=await fetch("https://"+host+"/api/health",{redirect:"error",signal:AbortSignal.timeout(15000)});
 assert.equal(r.status,200,host);
 const body=await r.json();
 assert.equal(body.status,"healthy",host);
 assert.equal(body.checks?.database,"connected",host);
 console.log(host,"healthy");
}
