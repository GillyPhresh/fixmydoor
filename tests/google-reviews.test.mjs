import { test } from "node:test";
import assert from "node:assert/strict";
import { reviewFeed } from "../server/google-reviews.ts";
import { GOOGLE_PLACE_ID } from "../shared/google-reviews.ts";

const env = { GOOGLE_BUSINESS_CLIENT_ID:"client", GOOGLE_BUSINESS_CLIENT_SECRET:"secret",
  GOOGLE_BUSINESS_REFRESH_TOKEN:"refresh", GOOGLE_BUSINESS_LOCATION:"accounts/1/locations/2" };
test("verified Google listing, anonymous rating, concurrent visitors, opaque pagination",async()=>{
  let calls=0;
  const feed=reviewFeed(env,async url=>{
    calls++;
    if(url.includes("oauth2"))return Response.json({access_token:"private"});
    if(url.includes("businessinformation"))return Response.json({metadata:{placeId:GOOGLE_PLACE_ID}});
    const more=url.includes("pageToken=upstream");
    return Response.json({reviews:[{starRating:more?"FIVE":"ONE",reviewer:{isAnonymous:true,displayName:"hidden"},
      createTime:"2026-01-01T12:00:00Z",comment:more?"hello":undefined}],nextPageToken:more?undefined:"upstream"});
  });
  assert.equal(await feed("untrusted"),null);
  const [first,second]=await Promise.all([feed(),feed()]);
  assert.deepEqual(first,second);
  assert.equal(calls,3);
  assert.equal(first.reviews[0].stars,1);
  assert.doesNotMatch(JSON.stringify(first),/hidden|upstream|private/);
  const last=await feed(first.next);
  assert.equal(last.reviews[0].text,"hello");
  assert.equal(last.next,undefined);
});
test("unconfigured, rejected or mismatched profiles return no content",async()=>{
  assert.equal(await reviewFeed({})(),null);
  assert.equal(await reviewFeed(env,async()=>new Response(null,{status:403}))(),null);
  let count=0;
  const wrong=reviewFeed(env,async()=>Response.json(++count===1?{access_token:"test"}:{metadata:{placeId:"another"}}));
  assert.equal(await wrong(),null);
  assert.equal(count,2);
});
