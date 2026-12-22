import test from "node:test";
import assert from "node:assert/strict";
import { allowsVideo, visitProblem } from "../shared/visit-policy.ts";
import { invoicePackage, localizedScope, packageTerms } from "../shared/service-prices.ts";
import { card } from "../server/mail-design.ts";

test("limit visits to Montréal and video to visual assessments",()=>{
  for(const city of ["Montreal","MONTRÉAL"," Montréal "])assert.equal(visitProblem({city,serviceProvince:"QC",serviceFsa:"h2x"}),"");
  for(const city of ["Laval","Montréal-Est","Toronto","Calgary"]) assert.match(visitProblem({city}),/No technician/);
  assert.match(visitProblem({city:"Montréal",serviceFsa:"M5V"},true),/Aucun technicien/);
  for(const repairType of ["door-repair","Home repairs & installation","furniture-repair","hinge-repair","door-alignment","Remote consultations"])assert.equal(visitProblem({repairType,visitMode:"REMOTE",city:"Toronto"}),"");
  for(const service of ["door-replacement","entry-door-installation","furniture-assembly","commercial-maintenance","unknown"])assert.equal(allowsVideo(service),false);
});
test("receipt uses purchased terms and labels funds received",()=>{
  const pack=invoicePackage({createdBy:"fixed-service",description:"Visit / Visite · Member / Membre −CA$5.00"},false);
  assert.equal(localizedScope(pack.scope,true),"Visite");
  assert.match(packageTerms(pack.code,false),/labour/);
  for(const fr of [false,true]){
    const msg=card("https://example.invalid",{fr,title:"Receipt · CAD 149.00",amount:"CAD 149.00",received:true,tag:"Receipt",copy:"Thank you",button:"Receipt",url:"",contact:"help@example.invalid"});
    assert.match(msg.html,fr?/Montant reçu/:/Amount received/);
    assert.doesNotMatch(msg.html,/Amount due|Montant à payer/);
    assert.match(msg.text,/CAD 149/);
  }
});
