# Run locally in PowerShell 7 after the Stripe release is deployed.
$ErrorActionPreference = 'Stop'
$project='a6e2306d-dca7-4dd6-8cb8-2be65b72bcd9'
$service='3f70cb91-a528-4931-80b3-5b2e47839a48'
$environment='29134135-d1e0-4cc7-a9c2-3d376c692b74'
$url='https://www.fixmydoor.ca/api/payments/stripe/events'
$target=@('--project',$project,'--environment',$environment,'--service',$service)
function Read-StripeSecret([string]$label) {
  $masked = Read-Host $label -AsSecureString
  try { return [Net.NetworkCredential]::new('', $masked).Password.Trim() } finally { $masked.Dispose() }
}
function Invoke-StripeSetup([string]$path,[hashtable]$form){
  $argsMap=@{Uri="https://api.stripe.com/v1/$path";Headers=@{Authorization="Bearer $key"};TimeoutSec=30;MaximumRedirection=0}
  if ($form) {
    $argsMap.Method='Post'
    $argsMap.Body=$form
    $argsMap.Headers['Idempotency-Key']="fixmydoor-ca-webhook-$accountId-v1"
  }
  try{Invoke-RestMethod @argsMap}
  catch{throw "Stripe could not verify $path. Check key permissions and internet connection."}
}
try {
  Write-Host 'FixMyDoor Services | Live CAD invoice payments'
  Write-Host 'No charge will be created. Use the FixMyDoor live Stripe dashboard.'
  $names = & railway variable list @target --json 2>$null | ConvertFrom-Json
  if($LASTEXITCODE -ne 0 -or !$names -or $names.RAILWAY_SERVICE_ID -ne $service -or $names.RAILWAY_ENVIRONMENT_ID -ne $environment){throw 'Unable to verify the live Railway service.'}
  if($names.PSObject.Properties.Name -contains 'FMD_STRIPE_LIVE'){throw 'Stripe is already configured. No changes made.'}
  $names=$null
  $accountId=(Read-Host 'Enter the FixMyDoor account ID from your dashboard URL (acct_...)').Trim()
  if($accountId -notmatch '^acct_[a-zA-Z0-9]+$'){throw 'Invalid Stripe account ID.'}
  $key=Read-StripeSecret 'Paste a live restricted key (rk_live_...) here only. Input is hidden'
  if($key -cnotmatch '^rk_live_[a-zA-Z0-9]{20,}$'){throw 'Expected a live restricted key.'}
  $account=Invoke-StripeSetup 'account'
  if($account.id -cne $accountId -or $account.country -ne 'CA' -or $account.default_currency -ne 'cad' -or !$account.charges_enabled -or !$account.payouts_enabled -or $account.capabilities.card_payments -ne 'active'){
    throw 'Account ID, Canadian currency, card acceptance or payouts could not be verified. No changes made.'
  }
  $null=Invoke-StripeSetup 'checkout/sessions?limit=1'
  $endpoints=Invoke-StripeSetup 'webhook_endpoints?limit=100'
  $found=@($endpoints.data|Where-Object {$_.url -eq $url})
  if($found.Count -gt 1 -or $endpoints.has_more){throw 'Review Stripe webhook destinations before continuing.'}
  $events=@('checkout.session.completed','checkout.session.expired','charge.refunded')
  if($found.Count){
    if($found[0].status -ne 'enabled' -or !$found[0].livemode -or @($events|Where-Object {$_ -notin $found[0].enabled_events}).Count){throw 'Existing webhook requires review.'}
    $signing=Read-StripeSecret "Enter the signing secret for $url"
  }else{
    $form=@{url=$url;description='FixMyDoor CAD invoices'}
    for($i=0;$i -lt $events.Count;$i++){$form["enabled_events[$i]"]=$events[$i]}
    $endpoint=Invoke-StripeSetup 'webhook_endpoints' $form
    if(!$endpoint.livemode -or $endpoint.url -ne $url -or $endpoint.status -ne 'enabled'){throw 'Could not verify webhook.'}
    $signing=$endpoint.secret
  }
  if($signing -cnotmatch '^whsec_[a-zA-Z0-9_]{16,}$'){throw 'Invalid signing secret.'}
  @{key=$key;signing=$signing}|ConvertTo-Json -Compress| & railway variable set @target FMD_STRIPE_LIVE --stdin *> $null
  if($LASTEXITCODE -ne 0){throw 'Railway update failed. The signing secret can be retrieved in Stripe Webhooks.'}
  Write-Host 'Railway received the configuration. Waiting for the signed webhook route.'
  for($i=0;$i -lt 30;$i++){
    Start-Sleep -Seconds 6
    try{
      $ts=[DateTimeOffset]::UtcNow.ToUnixTimeSeconds()
      $json='{"id":"evt_Readiness","type":"fixmydoor.readiness","livemode":true,"data":{"object":{}}}'
      $mac=[System.Security.Cryptography.HMACSHA256]::new([Text.Encoding]::UTF8.GetBytes($signing))
      $sig=[Convert]::ToHexString($mac.ComputeHash([Text.Encoding]::UTF8.GetBytes("$ts.$json"))).ToLowerInvariant()
      $mac.Dispose()
      $response=Invoke-WebRequest $url -Method Post -ContentType application/json -Body $json -Headers @{'stripe-signature'="t=$ts,v1=$sig"} -TimeoutSec 8
      if($response.StatusCode -eq 204){Write-Host 'Signed readiness check passed. No transactions created.';return}
    }catch{continue}
  }
  throw 'Deployment still needs verification.'
}finally{
  $names=$key=$signing=$endpoint=$mac=$null
}
