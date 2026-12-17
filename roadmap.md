# Roadmap

## Done
- Add "Our Manufacturing Facility" trust section at the bottom of the homepage, before the footer (factory name Aquamarine, SIDCO Phase 3 Khunmoh address, 15-years statement, no photograph).
- Persistent customer login: login form waits for the saved sign-in, dropped connections no longer look like a sign-out.
- Signed-in customers reopening the app land straight on their dashboard instead of the homepage.
- Saved delivery address: first order collects address, locality, PIN and GPS; later orders reuse it; "Change Delivery Address" updates the default; orders keep their own copy.
- Admin dashboard rebuilt around delivery cycles: Live Operations (active cycle, countdown to cutoff, live updates), Delivery Cycle History with read-only past cycles, per-cycle Excel export.
- New jar purchase and empty jar return: Water Refill / Water with New Jar at checkout, admin-set jar price (₹250), price breakdown and empty-jar reminder, admin labels and counts, Excel breakdown, driver records empties collected.
- Complete Kolahai Blu visual redesign: homepage, customer home, booking, orders, login/registration, password screens, addresses, profile/onboarding and water quality. Phone and desktop checks passed, including customer ordering/cancellation and every admin section; 43 automated tests and typecheck passed.
- Driver live check passed: assigned jar counts, address/navigation links, empty-count validation and delivery completion persisted correctly.
- Removed earlier test orders KB-000024, KB-000025 and KB-000029, their two test addresses, and all order/address/role rows created by the final checks.
- Changed order cutoff to 11:45 PM Srinagar time and managed daily route preparation to midnight (18:30 UTC); verified schedule metadata, cutoff boundaries, admin screen and 45 automated tests. The next overnight run has not yet been observed.
- Google Maps delivery addresses: map pin picker with search and current location, readable Google address at checkout and on My addresses, Google address details saved on addresses and orders. Checked on a phone-sized screen: pin to address, two orders with different pins, address change, lookup failure with retry, driver navigation to exact coordinates; 49 automated tests pass. The map itself cannot display in the test environment and is unverified.
- Delivery zones: admin "Delivery zones" section with a full-screen boundary editor, Active/Disabled switch, rename and delete; driver assigned per zone in the Drivers section (assigning activates the zone); each zone's daily limit is its driver's vehicle capacity with no overflow; checkout, saved addresses and place search follow active zones; route preparation runs per zone for its driver. Checked on a phone-sized screen with a temporary zone: add, assign, order inside, refusal outside (Pulwama pin), disable, rename, delete safeguard, delete; database rules checked for overflow, outside, disabled and driverless zones; 60 automated tests pass. Test zone, order KB-000052 and test address removed.

## Open
- Delivery zones: drawing corners by tapping the map could not be exercised in the test environment (the map does not display there); corners were entered by latitude/longitude. Check tap-to-draw on the real site.
- Delivery zones: no zone exists yet, so ordering is still Srinagar-wide (including the Kangan corner) until the owner draws the first zone and assigns a driver. Publish first so customers see the zone messages.
- Owner decision: new jar setting remains ₹249 (verified 17 Dec 2026), differing from the earlier ₹250 instruction. Left untouched because the redesign explicitly must not change prices.
- Collect payments from customers (owner asked on 15 Dec 2026; still undecided — customers currently pay the driver at the door).
