# Sports Center workspace

The app opens on **Enquiry**, with four administrator bottom tabs: **Dashboard, Enquiry, Sale, Service**. The three-dot menu contains follow-ups, quotations and management tools. Sales staff have Enquiry and Sale; technicians have Service. Existing inquiry and follow-up workflows remain available.

## Sales, AMC and customer service calls

For an existing configured database, apply [supabase/sales-service.sql](supabase/sales-service.sql) **after all existing migrations**, including the sales follow-up and service visit receipt migrations. This additive SQL creates sales, service calls, immutable service history, receipt queues, private customer links and access policies. It does not copy or reinterpret historical inquiry payments as new sales. Historical customers remain searchable from inquiries, gyms and institutional deliveries; record their actual sales separately if needed. Do not apply the base schema again to an existing database.

- **Sale:** Search inquiry and previous customer names to fill contact details, or enter a new customer. Add machinery from the catalog or type goods manually. Record paid and pending amounts, and Cash, UPI or a validated Cash + UPI split. The sale total is paid plus pending. Selecting an enquiry links it to the sale; saving marks it Converted, clears its follow-up and next action, updates collected amount and preserves a history entry in the same transaction. Retrying the same sale never converts or adds amounts twice.
- **Gym equipment:** Delivery starts one free calendar year of AMC and servicing. February 29 anniversaries clamp to February 28. Every sale retains its own goods and coverage dates. The gym directory shows the latest renewal date; technicians can inspect individual equipment coverage in service-call details. Future delivery coverage has not started yet.
- **Sports equipment / turf:** Delivery date only; no automatic AMC. **AMC renewal:** Choose its start date and 1 year, 2 years, 6 months, 3 months or 1–3,650 custom days. Renewal is due on the end date. Coverage applies to goods specified on that sale, not automatically to every machine at the gym.
- **Service:** Keep the gym directory, visit history and AMC workflow. Select a gym under Customer service booking link, generate its private link and share it with that customer. The link opens a booking form without login. Public callers cannot list customers, phone numbers, requests or payment records. Links authorize requests only, with a ten-request daily limit per gym; treat them as private bearer links.
- **Technicians:** Calls refresh every ten seconds while Service is open. Call the saved customer number, start work, then resolve with repair notes and amount collected (zero for free service). Choose the equipment sale or AMC contract when resolving. Active coverage forces free servicing; the database rejects a nonzero charge for covered equipment, and also matches known machine descriptions automatically. Resolution dates, technician identity and append-only status history are saved. A technician cannot change another technician’s claimed call. Administrators can resolve any active call.
- **Dashboard:** All six tiles open their underlying records: current-month sales value (paid + pending), gyms under care, gym renewal dates this month, outstanding sale amounts, active service calls and calls resolved this month. Business dates use India time. Sales payment snapshots are immutable; later collection adjustments are not part of this register yet.
- **WhatsApp:** Inquiry creation retains its editable prefilled message. Saving a sale, booking a service call and resolving it atomically queue PDF receipts with captions containing sale/payment or issue/resolution details. The existing WhatsApp server must be restarted with this code and its existing `AGENT_SEND_ENABLED=true` configuration for automatic delivery. The UI shows queue status and offers PDF download and sharing; on browsers without file sharing, attach the downloaded PDF in the prefilled WhatsApp chat. Interrupted sends are marked uncertain and are not automatically retried. Demo mode sends nothing; demo customer links work only in the same browser database.

The SQL is verified against embedded PostgreSQL (PGlite), including role permissions, private booking, atomic sale/AMC/receipt creation, duplicate submission protection, service history and queue claiming. Production deployment still requires applying the SQL, deploying the frontend and restarting the WhatsApp worker. `npm.cmd test` and `npm.cmd run build` validate the local code; browser visual QA requires a working browser connection.

Responsive React application for sales, dated follow-ups, gym service / AMC, and school and college equipment deliveries. Frontend: Vite + React. Backend: Supabase Auth + PostgreSQL with row-level security. Ready for Vercel.

## Run locally

Requires Node.js 22 or later.

```sh
npm install
npm run dev
```

On Windows PowerShell with script execution disabled, use `npm.cmd` instead of `npm`.

Without environment variables the application opens a **demo workspace**. It includes fictional sample records and saves edits and uploaded photos in this browser's IndexedDB database. The sidebar role selector previews admin and technician screens; demo mode is not authentication. Do not put real customer data in demo mode. Sample data is never inserted into Supabase. Clear the `sports-center-workspace` IndexedDB database in browser developer tools to reset demo data. Old local-storage records migrate automatically on first load.

## Connect Supabase

1. Create a Supabase project. Run [supabase/schema.sql](supabase/schema.sql) once in its SQL Editor against a new database, then run [supabase/quotations.sql](supabase/quotations.sql) and [supabase/machinery-database.sql](supabase/machinery-database.sql), in that order. Then apply `supabase/followups.sql`, `supabase/whatsapp-agent.sql`, and `supabase/staff-accounts.sql`. Inspect existing tables before choosing migrations for an existing database.
2. Create each team member in **Authentication → Users**. Disable public sign-ups in Auth settings; this is an invitation-only internal workspace.
3. Sign in using your phone number and password, then open **Staff accounts** to create team members with the `admin` or `technician` role. The server verifies the current administrator and provisions the protected profile. The same sign-in page routes people according to their assigned role.
4. Copy `.env.example` to `.env.local`. Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` to the project's URL and browser-safe publishable/anon key. Never use the service-role or secret key in the frontend.
5. Restart the dev server. Sign in with a provisioned account. Live mode starts with empty tables; add your real gyms and inquiries.

Admins can manage inquiries, outcomes, collected sales, gym contracts, visits and deliveries. Technicians can read the gym directory, insert visits attributed to their authenticated user ID and see their own visit history. RLS enforces these limits in the database; hiding navigation is not the security boundary. Visits are append-only for technicians. Admins see all visit history. There is no account signup flow or role switch in live mode. Password recovery is handled by the administrator through Supabase Auth.

## Workflows

- Inquiry creation has four primary fields: name, number, reason dropdown, calendar follow-up date. Choosing Other opens a required specification field.
- Follow-ups are filtered by exact calendar day, with previous/next day controls and a separate overdue list. Update notes, follow-up status and next date. Converted and Not interested inquiries leave the call list; closed deals remain in the inquiry register.
- Converted inquiries retain their historical collected amounts. The administrator dashboard now uses the separate sales register; legacy inquiry payments and institutional delivery values are not double-counted as new sales.
- Add gyms and their renewal dates. Log monthly AMC or machinery repair visits; select a common repair or describe another. Enter service date, coverage, amount received if chargeable, and renewal date. The visit renewal is a historical snapshot; admins edit the authoritative gym contract in Manage. Technicians cannot edit contracts. The directory's last-visit information in technician mode reflects only their own visible visits.
- Track institutions, head/contact number, equipment and quantities, delivery date, and equipment value. Repeated deliveries to the same school are supported.
- Dates and overdue/renewal calculations use India business time. All financial totals are INR. No deletion buttons are provided to prevent accidental loss of operational history.
- CSV export includes all inquiries, even when the screen is filtered. Formula-like cell values are escaped for spreadsheet safety.

## Verify and deploy

A deliberately hosted demo can set `VITE_DEMO_PREVIEW=true` in Vercel while both Supabase variables are absent. It displays a persistent demo notice and saves only in the visitor's browser. Remove that flag when configuring the real Supabase URL and public key; partial live configuration is rejected by the build guard. Hosted demo mode does not connect WhatsApp or provision the database.

```sh
npm test
npm run build
```

Import this repository into Vercel with the **Vite** framework preset. Use build command `npm run build` and output directory `dist`. Add the two `VITE_SUPABASE_*` variables to the Vercel project's environment, then deploy. Rebuild after changing these variables, as Vite embeds public configuration at build time. Add your Vercel URL to Supabase Auth's site URL configuration. No credentials or hosted projects are bundled in the repository.

Before production, verify RLS using two separate real accounts: the technician must not read inquiries, sales payment records or deliveries, change gyms or profiles, or read other technicians' visits. An admin must see all records. The embedded PostgreSQL tests exercise RLS locally; hosted permissions still need verification on the target Supabase project.

References: [Supabase password sign-in](https://supabase.com/docs/reference/javascript/auth-signinwithpassword), [Supabase user data and RLS](https://supabase.com/docs/guides/auth/managing-user-data), [Vite on Vercel](https://vercel.com/docs/frameworks/frontend/vite).

## Machinery database and Quotation Maker

Admins start in **Machinery database**. Add each machine with a photo, category, length, breadth, height, dimension unit, MRP, and specifications or included accessories. Upload JPG, PNG or WebP photos from your device; the app compresses them for storage. An HTTPS photo link is also available. Categories include Back, Biceps, Chest, Triceps, Shoulders, Abs, Legs, Dumbbells, Racks, Benches, Cardio and Accessories. Search ignores spaces and hyphens. Catalog pages show 24 machines at a time; Supabase loading retrieves all pages rather than stopping at 1,000 records.

Open **Quotation Maker** and press **+ New quotation**. Three dialogs collect the gym name and required WhatsApp number, let you add machinery consecutively, then show a pricing table. Repeated additions increase quantity. New lines use a tentative MRP of **₹1,00,000 per unit**, including catalog models marked price on request; this does not change catalog prices or existing quotations. Enter discounted prices individually or apply a percentage to every line's MRP (35% gives ₹65,000 per unit). Reapplying a percentage does not compound it. Quantities and individual prices remain editable. Save quotations to keep them across reloads; saved lines capture their own equipment details, prices and photos.

The Sports Center PDF names the customer's gym and WhatsApp number, lists machinery, MRP, discounted price, quantity and line totals, and includes total MRP, total discount and machinery subtotal. It displays **GST 18%** without a separate tax amount, **Transportation: As actual**, and a final total including GST. Transportation is separate. The quotation is signed by Mayuri Pathak. Press **Prepare PDF** to enable preview, download and WhatsApp sharing. Supported devices share the PDF through their native share menu; choose WhatsApp and the intended customer. **Download & open WhatsApp** downloads the PDF and opens the entered customer's chat with a prepared message; attach the downloaded PDF and send it there. Browser WhatsApp links cannot attach a local PDF or automatically send it. No server-side quotation sending is configured by this flow.

Demo mode stores records and photos in IndexedDB on this device. Existing local-storage demo records migrate automatically. Sample prices, dimensions and specifications are fictional. The sample lat pulldown photo is by Teddyhtsai, [Wikimedia Commons](https://commons.wikimedia.org/wiki/File:Diverging_Lat_Pulldown_Machine.jpg), CC0 1.0; other sample images are illustrative. Replace sample content with your own equipment information.

For live mode, apply `supabase/quotations.sql` once if quotation tables do not exist, then `supabase/machinery-database.sql`. The latter adds structured dimensions, specifications, categories and the `machinery-photos` Storage bucket. Admin-only RLS protects catalog records, quotations and uploads. Equipment photos in this public bucket can be viewed by anyone with the image URL. The live catalog starts empty. Migration and live RLS/Storage behavior require verification against your actual Supabase project.

## Follow-up outcomes and WhatsApp previews

Follow-up status can be New, Call done, Interested, Call not received, Not interested, Converted or Quoted. Pastel labels identify each outcome, including on mobile. Active inquiries require a next date and appear only in that day's scheduled list; changing the date moves them immediately. Not interested and Converted close the inquiry and clear its next date. Converted means bought from Sports Center; enter the amount collected for the sales dashboard. Closed inquiries remain in the inquiry register and can be reopened there. Existing Contacted/Won/Lost records normalize to Call done/Converted/Not interested without losing collected amounts.

After a new inquiry saves successfully, an editable WhatsApp preview opens with a message tailored to Gym machinery, Professional gym setup, Home gym setup, School equipment, Sports equipment or Other. WhatsApp messages and quotations consistently use Mayuri Pathak. Each message thanks the customer for enquiring at Sports Center, describes the relevant service, lists category-specific previous-work examples explicitly labeled as demos, asks for useful requirements and closes with an invitation to work together. No templates mention Zenith Fitness. Instagram links can be added later. Copy or edit the text, or open WhatsApp with the customer's number and prefilled message. The customer message is sent only when the administrator presses Send in WhatsApp. Existing inquiry rows have a WhatsApp preview button to reopen the message later.

Existing Supabase workspaces must run `supabase/followups.sql` to migrate statuses, allow closed inquiries without a follow-up date and add the Professional gym setup reason. New databases have these rules in `schema.sql`. RLS remains admin-only for inquiries; live migrations require an actual connected Supabase project.

## WhatsApp follow-up agent

WhatsApp requirement requests also appear in **Enquiry**. Apply `supabase/migrations/20261129105501_whatsapp_enquiry_capture.sql` after the service-booking migration. Greetings and order tracking do not create leads. New requirements create one open enquiry per conversation, or attach to a single matching open enquiry by normalized number; later messages enrich its separate requirements field. Existing staff notes, lead status, amounts and follow-up dates are retained. Closed enquiries keep their history; fresh requirements create a new lead. Newly created WhatsApp enquiries get today's India date for staff review, without enrolling or consenting the customer to scheduled WhatsApp messages. Requirements are searchable, included in enquiry CSV exports, and visible when updating follow-ups. The live enquiry register refreshes every 15 seconds while visible and on returning to the browser tab. Automatic collection requires the WhatsApp worker to be running.

The greeting offers five numbered services: gym setup, machinery/gym AMC, sports equipment, sports turf and other sports queries. Repair complaints collect the gym name, service address, machine/model and fault across messages. Complete details create a technician service call in the same database transaction as the booking confirmation. The callback number is taken from the authenticated WhatsApp sender. Existing gyms match by name and normalized phone; new customers get a gym record with AMC unconfirmed. Repeated identical open complaints reuse their service call. New AMC-plan enquiries stay in the administrator request list without booking a repair.

Apply `supabase/migrations/20261129104118_whatsapp_service_booking.sql` after the existing sales/service and WhatsApp migrations, then rebuild the separate agent worker. Technicians see WhatsApp bookings in Service, can call the customer, record the repair and resolve it. A selected or matched active equipment AMC forces a zero charge; the customer's claimed AMC alone never grants coverage. Resolving queues an immutable completion bill with the machine, issue, work, technician, date and AMC/free status or collected charge. Sending requires the running, paired worker and its existing send switch. Vercel deployment alone does not start WhatsApp automation. Demo simulation creates demo service calls and downloadable bills without sending messages.

The source repository is https://github.com/lexionitsolutions-ai/Sports-Center-Lead-Manager-. Clone it with `git clone --recurse-submodules` to retrieve the pinned Evolution Go dependency. For an existing clone, run `git submodule update --init --recursive` before using Docker Compose.

The **WhatsApp agent** page adds an administrator-only conversation inbox, explicit inquiry enrolment with a permission record, a daily follow-up time, customer replies, callback/review tasks, manual replies, takeover and opt-outs. Demo mode simulates conversations without sending messages or changing inquiry dates. The assistant uses guided English responses. It welcomes new individual contacts, collects machinery names and quantities across messages, shows catalog information and saves quotation, meeting, callback, service, order and general requests for Mayuri Pathak. Pricing, attachments and requests needing a person go to Mayuri for review. It does not invent prices, generate quotations in chat, transcribe voice notes, promise delivery or mark a sale Converted.

The backend runs continuously outside Vercel. It stores incoming events and outgoing messages in Supabase and uses the cloned Evolution Go 0.7.3 source in `evolution-go-source` (commit `80d7c72c0727e091425d10f5654b7ccf07e01abe`). Evolution Go is the WhatsApp transport; it is distinct from Meta's official WhatsApp Business Platform. Its license activation and linked-device connection must remain operational. Preserve its license notices and the attribution shown in the agent page.

### What you need to connect

1. A live Supabase project and a provisioned Sports Center administrator. Apply `supabase/whatsapp-agent.sql` **once**, after the existing schema and follow-up migration. It creates seven agent tables and controlled RPCs. Technicians cannot read conversations or invoke worker functions.
2. An always-on server with Docker Compose, outbound internet, and persistent storage. Put this workspace, including `evolution-go-source`, on that server. Your Vercel frontend stays separate. The supplied Compose setup runs Evolution, its own PostgreSQL database and the agent; Supabase remains your CRM database.
3. A licensed, activated Evolution installation and the WhatsApp Business number Mayuri will link using **Linked Devices**. Start with a test business number. Verify that she can continue using her iPhone and that outgoing phone messages pause the agent. A phone model does not provide access to normal SIM-call events.
4. Server environment values from `.env.agent.example`: Supabase project URL and **service-role/secret key**, Evolution **instance token and instance ID**, plus a random webhook secret. Docker also needs distinct Evolution administrator and database secrets. Put secrets directly in your server environment; do not send them in chat or put them in Vercel's `VITE_*` variables.

Copy `.env.agent.example` to `.env.agent` (git-ignored). Generate a separate value for each secret using:

```sh
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

Use hex for the Compose database password so it is safe in its connection URL. Keep `AGENT_SEND_ENABLED=false` initially. The first Compose start can use placeholder instance token/ID values while you obtain the real ones; do not enable sending with placeholders.

```sh
docker compose --env-file .env.agent -f compose.agent.yaml up -d --build
```

Evolution auto-creates its two databases inside the dedicated PostgreSQL container. The Manager is at `http://127.0.0.1:8080/manager/login` on that server. For a remote server, use an SSH tunnel or an authenticated HTTPS reverse proxy to access it. Sign in with your API URL and the configured Evolution global administrator key, complete license activation, create **one** instance, and pair the test WhatsApp number. Copy that instance's ID and token into `.env.agent`, then recreate the agent container. The Windows host has now completed the Docker build and startup, with PostgreSQL healthy, Evolution Manager reachable, and the agent health endpoint responding. The demo instance is now licensed and paired with the demo phone; automatic sending is enabled.

Set the **instance-specific** webhook in Evolution Manager to:

```text
http://agent:8787/webhooks/evolution/<AGENT_WEBHOOK_SECRET>
```

Subscribe to `MESSAGE`, `SEND_MESSAGE` and `CALL` events. Keep Evolution's global webhook empty and its `rejectCall` setting **false**: rejecting calls immediately would prevent Mayuri answering them. Keep `WEBHOOK_FILES=false` to avoid sending large base64 attachments; attachments create review tasks instead. The webhook URL above uses the private Compose network. For separately hosted services, use an HTTPS URL with the same path. Redact that secret path from proxy/access logs.

On this Windows PC, Docker Desktop is installed at `D:\Docker` and its WSL data is at `D:\DockerData`. WSL is the Linux runtime used by Docker; a separate Ubuntu installation is unnecessary. After Docker Desktop starts, use `node scripts/local-agent.mjs start` to build/start the services, `node scripts/local-agent.mjs status` to check them, and `node scripts/local-agent.mjs stop` to stop them without removing data. The private `AGENT_DOCKER_STORAGE_PATH=D:/DockerData` setting makes the helper check space on the actual Docker drive; it does not relocate Docker storage. The helper also adds Docker's binary directory to the child process PATH so credential helpers work immediately after installation. Evolution's build uses two Go compiler processes to reduce memory pressure on this PC.

For a backend without Docker, use Node 22+ and a separately configured Evolution server:


```sh
npm ci
npm run agent
```

On Windows PowerShell, use `npm.cmd`. Set `EVOLUTION_URL` to the actual Evolution origin. The worker listens on port 8787 and exposes `/health`; HTTPS termination and ingress limits belong at your reverse proxy. The webhook accepts only the configured instance and a 32+ character secret path, commits events before acknowledging them, and does not store raw payloads or instance tokens. Only the backend has the service-role key. Back up the Evolution PostgreSQL volume and your Supabase data; do not remove database volumes during routine upgrades.

### Pilot and enable

1. Deploy the updated frontend. Open **WhatsApp agent** as an administrator. Its status should show a live worker with sending disabled. Enable automation to inspect queued work while the environment send switch is still false. Manual messages also remain queued with that switch off.
2. Enrol one test inquiry, record the customer's actual permission, and choose a follow-up date. Follow-ups send once per inquiry/date from the configured time (default 10 am) until 6 pm **Asia/Kolkata**. Overdue dates are not automatically messaged. Dates and closed statuses continue to be edited in the existing inquiry/follow-up screens.
3. Check queued messages in the conversation. Clear or review any test work before enabling real sending. Set `AGENT_SEND_ENABLED=true`, recreate/restart the agent, and verify the dashboard says sending permitted. Enabling this switch permits any still-valid queued manual or automatic messages to send.
4. Verify a due follow-up, an incoming reply, `contact me tomorrow` followed by `YES`, `call me`, `STOP`, a manual reply and takeover/resume. Customer replies cancel queued automated messages; a reply earlier that same day suppresses that day's follow-up. Dates change only after confirmation. `Not interested` ends follow-ups without overwriting a Converted sale. `STOP` is applied even while automation is paused. Re-enrolling an opted-out customer is blocked pending a new consent review.
5. Test duplicate webhook delivery and restarting the worker. Uncertain sends are **not automatically retried**. Check WhatsApp before composing another reply. `Sent to WhatsApp` records a successful send acknowledgement, not customer delivery or a read receipt. Pausing cannot recall a request already in flight.

The queue claims one job atomically, checks conversation revisions and current inquiry state before sending, and cancels stale jobs after takeover, replies, date changes or closure. Keep the server clock synchronized. The UI refreshes agent history every 10 seconds; use **Refresh** to also reload inquiry dates changed by the assistant. It shows the latest 200 conversations and the selected conversation's latest 100 incoming and 100 outgoing messages.

### Missed calls

Leave **Missed-call replies** off until live tests confirm the exact call events from your paired iPhone. Evolution call offers, acceptance and termination are correlated by call ID. Only explicit `timeout`/`missed` termination outcomes qualify, after a 30-second grace period; an acceptance event suppresses a reply. Repeat missed-call replies are limited to one per customer per hour. Unknown call outcomes are ignored. Only contacts with recorded messaging permission and an active assistant qualify; an ordinary missed call does not establish that permission.

**Normal SIM calls on the iPhone require a business telephony provider.** The implementation includes a bridge endpoint, not a completed provider-specific integration. Select a provider that can ring/forward to Mayuri, report the original caller number and distinguish missed from answered calls. Your bridge must verify the provider's native webhook signature and send:

```http
POST /webhooks/telephony
X-Agent-Timestamp: <Unix seconds>
X-Agent-Signature: <hex HMAC-SHA256 of timestamp + "." + exact raw JSON bytes>
Content-Type: application/json

{"id":"unique-provider-call-id","event":"call.missed","phone":"+919876543210","occurredAt":"2026-11-23T05:00:00Z"}
```

Use the separate `TELEPHONY_WEBHOOK_SECRET`. Events/signatures older than five minutes are rejected and call IDs are deduplicated. Expose this endpoint over HTTPS only when a verified bridge is ready. The same dashboard missed-call switch and consent checks apply. No SIM-call monitoring or iPhone app has been installed.

Run `npm test` and `npm run build` before deployment. Tests include an isolated PostgreSQL runtime for migration execution, RLS, queue claims, date confirmation, opt-outs, event deduplication and call suppression, plus transport and webhook tests. The live Supabase connection, worker heartbeat and Docker startup are verified on this host. The demo instance is activated and paired; the expanded scenario tests use an isolated database and browser without sending real test messages. Test the live phone behavior using the pilot above.


## Phone sign-in and staff accounts

Production app: https://sports-center-lead-manager.vercel.app. Database project: `lroqwihqwazhdnksgqvy`. The live workspace starts empty; demo records were not inserted.

People sign in with a 10-digit Indian phone number (or an international number prefixed with +) and their password. Numbers normalize to one account. Internally, a reserved `.invalid` email identifier lets Supabase password authentication work without collecting an email address or configuring SMS. That internal identifier is not a real inbox; email reset links are not available. Passwords are handled by Supabase Auth and are never stored in the profiles table or repository.

Administrators open **Staff accounts**, enter the person's name, phone, initial password and access level, then create the account. Technicians see the gym directory and their own service visits. Administrators have full business and staff-management access. Share initial credentials privately. There is no self-registration or client-side role assignment.

Apply `supabase/staff-accounts.sql` after the existing migrations and deploy the `staff-accounts` Edge Function from `supabase/functions/staff-accounts/index.ts`, including `shared/staff-domain.js` with the same relative directory layout. The function authenticates the bearer token with Supabase Auth and independently checks the caller's administrator profile. Gateway JWT verification is disabled because the function performs these checks itself. Public requests are rejected. It uses its built-in server-only service-role environment key; that key must never enter the frontend.

Trusted Auth Admin API metadata provisions a profile when the user is created or metadata is applied. Unprovisioned Auth accounts have no workspace role and cannot access business records. Public signup cannot supply administrator-controlled app metadata. Existing administrator password resets require a trusted server-side Auth Admin API operation; no email-based recovery is exposed. The initial one-use administrator bootstrap endpoint has been replaced by the authenticated staff-only function.


## Aerofit Aero Power catalog import

The live machinery database includes a starter selection of 19 Aero Power Series models from the manufacturer listing at https://aerofit.co/product-category/commercial-strength/?pa-series=147, retrieved on 23 November 2026: three each for Chest, Back, Shoulders, Abs and Legs, and two each for Biceps and Triceps. Dual-purpose machines have one primary catalog category; their full exercise names remain visible. Product descriptions are concise summaries, with published dimensions and weight stacks preserved. An inconsistent muscle-target label on AF-4819 was omitted and noted. Two listings without usable specifications were replaced by documented models.

Apply `supabase/migrations/20261123174342_aerofit_catalog_metadata.sql` to an older database before importing. The migration adds brand, series, model code, source URL and a price-on-request flag while preserving admin-only catalog RLS. Unique source/model indexes prevent duplicate imports. The source manifest is `data/aerofit-aero-power.json`.

The selected pages publish no retail prices, so these models display **Price on request**. Their zero numeric placeholders are not confirmed prices. New quotation lines currently use the explicitly requested tentative ₹1,00,000 MRP without changing the machinery database. Saving a positive MRP clears the flag. Images are copied into the existing Supabase `machinery-photos` bucket, avoiding dependence on manufacturer hotlinks and supporting quotation photo downloads.

To rerun the import, set `SPORTS_CENTER_IMPORT_PHONE` and `SPORTS_CENTER_IMPORT_PASSWORD` in the process environment, ensure the ignored `.env.local` contains the public Supabase configuration, then run `node scripts/import-aerofit.mjs`. Use an administrator account. Existing source/model matches are skipped and their edits are preserved. Never commit credentials. No prices, dimensions or accessories are guessed when missing from the source.


## Expanded WhatsApp assistant

Apply `supabase/migrations/20261124132142_expanded_whatsapp_assistant.sql` after `supabase/whatsapp-agent.sql` when upgrading an older installation. This migration has been applied to the live project. It adds administrator-only customer requests, conversation context and meeting slots. The worker is rebuilt separately from the Vercel frontend.

In **WhatsApp agent**, **Reply to new incoming contacts** permits replies to new individual chats without enrolling them as inquiry follow-ups. Scheduled follow-ups still require recorded permission. Groups are ignored; STOP and human takeover pause replies. Resume an existing paused conversation explicitly. Photos and voice notes require review. Guided replies cover greetings, machine catalogs, quotation requirements, commercial and home gyms, schools and sports equipment, meetings, callbacks, service and AMC, orders and delivery questions, general questions and requests for a person. The ready-response library previews each scenario.

**Customer requests** stores the customer's messages across turns. Administrators can open the conversation and mark requests handled. Quotations collect machine names, quantities, delivery location and optional budget; prices and the final quotation await Mayuri Pathak's review. No price, stock, delivery deadline or appointment is invented.

**Meeting times** contains six explicitly labelled demo slots across the next three days. Administrators can hide them or add real proposed times in India time. Selecting a slot or supplying another time creates a pending meeting request, not a confirmed booking or a calendar reservation. Replace the demo times with Mayuri's actual availability before business use.


## Warm replies and Mayuri action summaries

Apply `supabase/migrations/20261124134237_warm_assistant_summaries.sql` after the expanded assistant migration and the machinery schema. It grants the worker read access to the machinery catalog and adds worker failure reporting and assigned task summaries. The migration and updated worker are deployed to the demo setup.

The assistant responds on Mayuri Pathak's behalf and identifies itself as her assistant. Services questions receive a direct overview. A new explicit topic can interrupt an earlier collection flow. Messages received together are considered individually, with distinct requests retained and duplicate reply text consolidated. Unknown questions receive a warm clarification and a review task. Photos and voice notes receive an acknowledgement and request for typed details, while remaining available for Mayuri to review. Explicit human requests, opt-outs and manual takeovers retain their pause behavior.

**Mayuri's action summary** shows each open task across conversations, its assigned owner, customer-supplied requirements, priority and the next step. Repeated details update an existing open task. Summaries are evidence-based extracts of customer messages, not a language-model interpretation. Guided replies do not guarantee answers to arbitrary questions. Unverified prices, stock, bank details, availability and appointments await Mayuri's confirmation. No language-model API key is configured. Summaries are shown inside the administrator workspace; no separate WhatsApp summary is sent to a staff phone.

The live pilot exposed a missing catalog SELECT grant: the previous worker could heartbeat while its reply cycle failed. Reference-data failures now allow requirement collection to continue and display a warning, while cycle failures are surfaced separately from the heartbeat. Permission regression tests query the catalog under the actual service role. Browser tests use isolated local demo data; the customer's existing unanswered demo messages were processed after restoring the earlier automatic handoff, and the transport acknowledged the reply.


## Monthly AMC visits and service receipts

Administrators see this month's AMC totals on Overview and the visited/pending lists in Service & AMC > Monthly AMC visits. Each active gym requires one AMC-covered visit per calendar month in India time. Repeated visits count once; paid repairs, future visits, expired contracts and missing AMC renewal dates do not fulfill the current requirement. Saving a qualifying visit updates the list immediately. Set confirmed renewal dates through Manage to include the five new gym entries; their shared temporary number is 8261917690, and their owner/location/AMC details remain unconfirmed.

Apply `supabase/migrations/20261124172214_service_visit_receipts.sql` to existing databases, then run `supabase/service-gyms.sql` once (reruns skip matching names). New visits atomically queue one immutable service receipt, with the saved gym number and visit details snapshotted at creation. Existing visits are not backfilled. After saving, the visit detail shows receipt delivery status and offers a PDF download. The PDF highlights the gym, date, technician, completed work, AMC coverage or amount received; placeholder fields and contract metadata are omitted.

Rebuild the separate Docker agent after this migration. It sends PDFs through Evolution's private document upload endpoint when `AGENT_SEND_ENABLED=true`, independently of conversation automation. Queued receipts wait while sending is disabled. Failed or uncertain sends are visible in visit details; interrupted sends are never retried automatically. Sent means the transport acknowledged the send, not delivery/read confirmation. Receipt echoes do not trigger conversation takeover. Demo mode generates downloads without sending WhatsApp messages.

Quotation selection cards display the current quantity of each selected machine and update as more units are added.

Administrators can use the + New inquiry button in the bottom navigation from any page. Saving opens the existing editable WhatsApp message preview. Saved visit details also let the recording technician or an administrator request the PDF receipt through Send receipt on WhatsApp, including older visits without a receipt. Apply supabase/migrations/20261124173707_technician_receipt_send.sql. Requests reuse the receipt queue and never duplicate a queued, sending or sent receipt. Failed or uncertain sends require checking WhatsApp and explicitly confirming a retry. Technicians cannot send another technician's visit receipt or override the saved recipient.


The administrator inquiry shortcut URL is https://sports-center-lead-manager.vercel.app/?action=new-inquiry. It waits for authentication and opens the blank inquiry form for administrators. Configure an iPhone Shortcut with URL then Open URLs, and assign it in Settings > Accessibility > Touch > Back Tap > Double Tap. The iPhone setting must be configured on the user's device. The action parameter is removed after handling so a normal reload does not reopen a dismissed form.


Contact-prefilled inquiry links use /?action=new-inquiry#name=<URL-encoded name>&phone=<URL-encoded phone>. An iPhone Shortcut can select one contact, extract phone numbers, ask which number to use, URL-encode the name and chosen number, then open this link. The selected details prefill editable fields; no inquiry or message is saved/sent until the user acts. The app removes the contact fragment after handling it. Existing blank inquiry links continue to work.


## Sales follow-up workflow

Apply supabase/migrations/20261124180240_sales_followup_history.sql after the existing schemas and staff-accounts.sql. The live migration adds call outcomes, next actions, a revision counter and protected followup_history. Each update records the actor, India-time display timestamp, notes, lead status, amount and next date. Previous notes are imported as previous records with the original call date explicitly unknown. System changes to lead state/dates are also audited.

Follow-ups has Scheduled, Overdue, Upcoming and Closed lists with search and status filters. Connected calls and closure require notes. Every active lead update requires today or a future date. Closed leads keep their history and can be reopened with a new date. Saves use a controlled RPC, request deduplication and revision checks to avoid duplicate history or silent overwrites. Demo mode simulates and persists the same workflow locally.

Administrators can create Salesperson accounts through Staff accounts. Redeploy the staff-accounts Edge Function with the updated shared/staff-domain.js. Salespeople share the inquiry register, create inquiries, record follow-ups and use WhatsApp previews. They cannot access gym/service records, agent conversations, quotations or staff administration. Database policies enforce this separation. No existing account is reassigned, and no new staff credentials are generated by this migration.


The inquiry form includes Choose contact beneath Contact number. Compatible secure browsers use navigator.contacts.select with name and tel only; multiple numbers require a selection. iPhone Safari uses an explicit Open iPhone Shortcut route to the user-configured New Inquiry shortcut, with one-time setup instructions shown inside the form. It cannot read the iPhone address book directly from Safari. The shortcut returns a new prefilled inquiry form, so select the contact before entering remaining details. No contacts are uploaded or saved by the selection button.



## Contact import reliability and regression tests

The existing Shortcut URL remains supported:

```text
https://sports-center-lead-manager.vercel.app/?action=new-inquiry#name=Test%20Customer&phone=9876543210
```

URL-encode the selected name and phone separately, insert their blue variables in that address, then use Open URLs. No Shortcut format change is required. Query parameters are also accepted as a fallback; fragment values take precedence, with valid query values used when a fragment value is missing or unusable. The fragment format remains preferred because contact details are not included in the initial HTTP request.

The reported blank-phone symptom was reproduced before the fix in an already mounted tab: a name-only inquiry remained unchanged when the complete contact hash arrived, while loading the complete URL as a new document populated both fields. The supplied complete URL parsed successfully; the trailing space after its name was not the cause. The app previously captured an import only at initial mount, listened to no navigation/resume events, and reused the same inquiry component key, so its useState initializer could retain stale/blank values.

Imports now capture name and phone together, wait for authenticated sales access, recheck the latest URL before consumption, and create a fresh inquiry form instance per import. Hash changes, history navigation, page restoration, focus and visible-tab events are observed. Duplicate notifications after URL cleanup preserve user edits. Recognized import parameters are removed only after capture; unrelated URL parameters are retained. No inquiry is automatically saved, and no imported contact data is logged by production code.

Imported Indian mobile numbers normalize to ten digits, including optional +91/91/0091/0 prefixes. Spaces, brackets, hyphens, Unicode direction/zero-width marks and bounded extra percent encoding are handled. Explicit non-Indian international numbers retain their +country-code format. An unreadable imported phone produces a form error rather than failing silently.

Run the parser and observer regression tests with `node --test tests/inquiry-shortcut.test.js`, or run the full suite with `npm test`.

The browser regression runner is `tests/browser/inquiry-shortcut.mjs`. It uses Playwright Chromium and WebKit with mobile viewports and mocked authentication. Install those engines in your test tooling; set PLAYWRIGHT_MODULE to the Playwright module URL if it is outside the project, PLAYWRIGHT_BROWSERS_PATH when using a custom browser cache, and optionally CHROME_EXECUTABLE for an installed Chrome.

Start the isolated demo server in one terminal:

```powershell
node node_modules/vite/bin/vite.js --host 127.0.0.1 --port 5178 --config tests/browser/vite.shortcut.config.mjs
```

Start the mocked-auth configuration in another terminal:

```powershell
$env:SHORTCUT_AUTH_TEST='true'
node node_modules/vite/bin/vite.js --host 127.0.0.1 --port 5177 --config tests/browser/vite.shortcut.config.mjs
```

Then run `node tests/browser/inquiry-shortcut.mjs`. These configurations never use the live Supabase project. The browser tests verify initial and repeated imports, open-modal replacement, navigation/resume events, query fallback, delayed sign-in, role checks, URL cleanup, preservation of edits after duplicate events, and no automatic inquiry saves.


### Diagnosing a missing phone in a Shortcut launch

Failed imports have an expandable Import check. CI3 contains counts only, never contact values. `fragment-phone=0; query-phone=0; characters=0` means the browser did not deliver a phone parameter; number normalization cannot recover data absent from the opened URL. Inspect the actual final URL action rather than only the preceding Text preview.

Keep the complete address on one line without a literal space before `&phone=`. Since names and numbers are already individually URL-encoded, a Replace Text action can remove remaining literal whitespace from the complete Text URL: enable Regular Expression, search for `\s+`, and replace with an empty string. Feed Updated Text into URL, then explicitly select that URL action's output as the input to Open URLs. A space can terminate a URL extracted from text, or Open URLs may still reference an older variable. Encoded name spaces (`%20`) remain intact. Re-test on the handset after correcting the final action inputs.
