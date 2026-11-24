# The entrance prototype

Open `http://localhost:4186/entrance.html` in the isolated owner preview. The ordinary homepage at the same origin is the comparison. The design checkpoint applies before a staging push or rollout to the portals.

## FixMyDoor colour reference

The local entrance, expansion screens, and owner gallery use `client/src/brand.css`. The public homepage supplies the cream navigation (#F7EFE4), theme brown (#6B4423), gold detailing (#D4A574), heading colour (OKLCH 35% 0.12 30) and booking action (OKLCH 55% 0.24 40). The header uses the same logo image as www.fixmydoor.ca. Walnut, stone, and bronze describe the materials inside the scene. The current desktop and mobile evidence is in `%USERPROFILE%/.codex/visualizations/2026/11/24/fixmydoor-brand-review`.

## Art direction

The bronze door and threshold in `client/public/logo.svg` supplied the material palette. Three editable directions are in [the existing Figma file](https://www.figma.com/design/OLZVf1ru9T0dbYUWHNiBij?node-id=3-20).

| Direction | Composition and motion | Commercial and technical assessment |
| --- | --- | --- |
| The threshold | Instrument Serif, charcoal editorial panel and a full-height bronze-and-walnut entrance. The leaf swings into a furnished room. | Selected. The door recalls the logo, the services are recognizable and the booking action stays visible while the visitor explores. Small screens have a separate camera and compressed scene plates. |
| The technical section | Ink survey drawing, monospace annotations and an exploded opening on a measured grid. | Precise and inexpensive to render. Strong candidate for explaining alignment and dispatch tasks. As the homepage it asks prospective customers to interpret a technical diagram. |
| Material library | Overlapping clay, timber and stone specimens, italic display type and a sliding macro lens. | Strong touch interaction and tactile brand recognition. Better suited to hardware and finishing selections, where the close-up has a direct purchasing purpose. |

## Interaction and materials

The entrance, room, artwork, bench, tree and hardware are modeled in code. The texture generator produces the original surface maps. Instrument Serif is self-hosted under the SIL Open Font License included with the font. Three.js is loaded separately after the copy and booking link render. A single demand-driven renderer batches shared materials and suspends offscreen. Native scroll, pointer input and CSS supply the motion. This prototype requires no external scene host, account or animation editor.

Desktop pointer position shifts the camera. Horizontal touch movement or the equivalent view controls let visitors inspect the work on phones. The door swings around its jamb, camera presets isolate the handle and joinery, and downward scrolling advances the camera and door together. Mobile keeps its booking action above the model. Reduced-motion, data-saver and unavailable-WebGL paths use independently composed views rendered from the same model. Changing a view still reveals the appropriate detail in these modes.

The quotation request, three service-specific requests and remote-consultation link use the existing booking form. Scheduling, payments, authentication and portal screens remain owned by their existing modules.

## Reproduce the visual checks

Use the built Express application on loopback with a copy of a synthetic SQLite fixture and local upload storage. Keep external providers unconfigured. Set `FMD_APEX_PORT` to the preview port and `FMD_APEX_ARTIFACTS` to an external artifact directory. Set `FMD_AXE_PATH` to a local copy of axe-core for the automated accessibility scan.

- `node scripts/create-entrance-materials.mjs` regenerates the original surface maps.
- Build the ordinary application first, then run `node scripts/build-entrance-preview.mjs` to emit the local-only preview. Its HTML already contains the service request and responsive scene plate before React hydrates. Ordinary deployment builds omit this preview entry.
- After scene or camera edits, run `node scripts/render-entrance-frames.mjs` to render both compositions, four still views per layout and 97 frames per rail. The exporter loads only local materials. Rebuild the optional preview to copy the rendered sheets.
- `node scripts/verify-entrance-preview.mjs` records the browser journeys and exercises motion, booking links, responsive layout, keyboard, localization and fallbacks. It also measures a cold, throttled mobile session. All browser traffic in the harness is restricted to loopback.
- The timing sample records observed interaction duration. Field INP and percentile-based Core Web Vitals require representative visitor measurements.
- Run the browser harness with `films` for native, real-time recordings. Build the viewing page with `node scripts/build-entrance-review.mjs`, then run the harness in `review` and `webgl` modes. The first opens the gallery on both screen sizes and checks video playback. The second exercises actual WebGL even on a machine with software rendering.

Project Apex has a visual acceptance gate. The owner reviews the working local prototype and both recordings before adapting the portals, recruitment and staff workflows to the selected direction.

## November 24 local review

### Revised entrance and role studies

Open the [interactive entrance](http://127.0.0.1:4186/entrance.html) or the [local motion gallery](http://127.0.0.1:4186/entrance-motion-review/index.html). The two primary films preserve real elapsed time. The additional walkthroughs show the handoff to the existing service request form.

The camera approaches the bronze pull, follows its arc as the walnut leaf swings, then passes the threshold after clearance. Reversing direction preserves the current position and velocity. Horizontal touch movement or the native keyboard slider lets the visitor inspect a particular point. Vertical swipes retain normal page scrolling. Desktop WebGL uses the actual scene. Phones and recognized software rasterizers decode adjacent sheets from the same model on demand. Reduced-motion and data-saver preferences use still views.

The gallery includes four illustrative role samples. Customer work emphasizes the quotation and deposit status, technician work the assigned visit, business work the property and recurring visit, and staff work the dispatch status. These are review samples. Applying the visual identity to authenticated screens requires the owner's design decision.

In the revision's Chromium checks both languages fit nine widths. The booking and remote consultation links, first tap before renderer load, interrupted motion, horizontal and vertical gestures, keyboard inspection, reduced motion and both recording players passed. In a warm phone run, 64 distinct opening frames appeared over 2.27 seconds. Median spacing was 33 ms and the 95th percentile was 50 ms. Three throttled cold runs measured LCP of 1.304, 1.304 and 1.264 seconds, zero layout shift, and maximum observed interaction durations of 48, 80 and 80 ms. These are lab results from emulation. The evidence is in `%USERPROFILE%/.codex/visualizations/2026/11/24/fixmydoor-apex-motion`.

The revision also passed an opening, interior and booking walkthrough in the mobile WebKit engine. This caught WebKit attempting TLS on the local HTTP preview. The development server omits the upgrade directive only when its environment is explicitly `development` and its bind address is `127.0.0.1`. The final loopback HTTP check and WebKit walkthrough passed after restart.

### Earlier prototype baseline

The ordinary build, opt-in preview build, typecheck and 46 regression tests passed. Chromium verified the opening leaf, detail views, scroll-driven hinge, service-specific booking and remote consultation. Both languages passed at widths from 320 to 1680 pixels. The automated WCAG A/AA scan reported zero violations in the prototype. Reduced motion, unavailable WebGL and the pre-hydration booking link were checked separately.

Three cold mobile emulations (390 × 844, DPR 2, 4× CPU, 150 ms latency and 1.6 Mbps down) measured LCP of 1.336, 1.512 and 1.196 seconds. All three had zero CLS. The slowest observed event duration in each run was 112, 72 and 96 ms. These are Chromium lab measurements. Physical handset and field performance are unmeasured.

The owner evidence directory is `%USERPROFILE%/.codex/visualizations/2026/11/24/fixmydoor-apex`. The current loopback server also serves `/entrance-review/index.html` with the two 24-second browser recordings and the previous homepage for comparison. The recordings use real composited frames with idle holds shortened. The separate review gallery and footage are outside the release source.
