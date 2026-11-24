# Montréal service landing preview

Open `http://127.0.0.1:4186/entrance.html` on the preview computer. The earlier motion-gallery bookmark also opens this page. This opt-in entry is built separately from the public homepage and the authenticated portals.

The locally saved Repaira cover guided the composition: headline, work photograph, overlapping enquiry panel, and a short introduction. The page uses the existing FixMyDoor logo, bilingual copy, shared brand colours and photographs from the project’s public-facing service library. The service and appointment choices pass through a native GET form to the existing booking form. The two public choice values carry no customer details.

## Reproduce the checks

1. Build the normal application and start the synthetic loopback preview with external providers disabled.
2. Run `node scripts/build-entrance-preview.mjs` to build the additional entry and its photos. The formerly shared gallery build command also builds the current entry.
3. Set `FMD_APEX_ARTIFACTS` to an absolute directory outside the checkout and, if needed, `FMD_APEX_PORT` to the preview port (default 4186).
4. Run `node scripts/verify-service-landing.mjs`. Chromium checks English and French layouts, rendering of the photographs, service selection, remote/on-site prefill in the existing booking form, and the former review bookmark. The test captures desktop and mobile screenshots without submitting a booking.

The owner reviews this local design before a rollout. Previous motion recordings are historical artifacts.
