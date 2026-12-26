import test from "node:test";
import assert from "node:assert/strict";
import { allowsVideo, visitProblem } from "../shared/visit-policy.ts";
import { invoicePackage, localizedScope, packageTerms } from "../shared/service-prices.ts";
import { card } from "../server/mail-design.ts";

test("allow national intake and restrict video to visual assessments",()=>{
  for(const city of ["Montreal","MONTRÉAL"," Montréal "])assert.equal(visitProblem({city,serviceProvince:"QC",serviceFsa:"h2x"}),"");
  for (const [serviceProvince,serviceFsa] of Object.entries({AB:"T2P",BC:"V6B",MB:"R3C",NB:"E3B",NL:"A1C",NS:"B3J",NT:"X1A",NU:"X0A",ON:"M5V",PE:"C1A",QC:"G1R",SK:"S7K",YT:"Y1A"}))
    assert.equal(visitProblem({city:"Town",country:"CA",serviceProvince,serviceFsa}),"",serviceProvince);
  for(const city of ["Laval","Montréal-Est","Toronto","Calgary"]) assert.equal(visitProblem({city}),"");
  assert.ok(visitProblem({city:"Toronto",country:"US"}));
  assert.ok(visitProblem({city:"Montréal",serviceFsa:"M5V"},true));
  assert.ok(visitProblem({city:"Regina",serviceProvince:"SK",serviceFsa:"V6B"}));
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
