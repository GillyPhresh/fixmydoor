# Google reviews for FixMyDoor

The footer and homepage link to the Google Maps listing and the review form. These links work without an API key. The site never posts on a visitor’s behalf.

## Connect the verified listing

1. Sign into Google with an account that manages the FixMyDoor Services listing. Check the profile is verified.
2. Follow [Google’s access instructions](https://developers.google.com/my-business/content/prereqs) for a company-owned Google Cloud project. If access has already been granted, use that project. Enable the Google My Business API and My Business Business Information API.
3. Have the project administrator create an OAuth client and use [Google’s authorization flow](https://developers.google.com/my-business/content/implement-oauth) with offline access and the `https://www.googleapis.com/auth/business.manage` scope. Authorize with the account from step 1. Handle credentials only in a secure environment. Never paste tokens into chat, source files or screenshots.
4. Identify the numeric account and location IDs using the Account Management and Business Information APIs. Verify the location metadata matches the Google Maps place ID in `shared/google-reviews.ts`. This place ID is different from the numeric location ID.
5. In the Railway service variables, set `GOOGLE_BUSINESS_CLIENT_ID`, `GOOGLE_BUSINESS_CLIENT_SECRET`, `GOOGLE_BUSINESS_REFRESH_TOKEN` and `GOOGLE_BUSINESS_LOCATION` (format `accounts/123/locations/456`). Keep secrets server-side. Use separate authorization for staging if connecting it.
6. After deployment, check `/api/google-reviews` returns 200 with the correct public reviews. Compare several reviews with Google Maps. Visit `/#google-reviews` in English and French on mobile and desktop. Try **More reviews** when available.

## Behaviour

The server reads the [Google reviews list](https://developers.google.com/my-business/reference/rest/v4/accounts.locations.reviews/list) on demand in pages of three, most recently updated first. It keeps results in memory for up to five minutes from the first request. Refreshing the page after that interval fetches the latest published content. A visitor with an expired continuation can open Google Maps or reload. There is no permanent import or automated email.

A 204 response means the feed is unavailable. Check the listing, access grants, API enablement and Google service status. The homepage can still show approved website feedback under its own label. Remove the four service variables and revoke the Google authorization to disconnect.
