# Gary · Customer Connect

A dedicated, responsive customer page for housing, employment, and paperwork assistance. Available at `/` and `/customer`.

Customers can share feedback, request assistance, or do both on one compact page designed for a one- to two-minute visit. The form supports:

- Three required feedback answers: representative name, service area, and one overall star rating.
- Hovering previews every star up to the pointer; leaving restores the clicked rating. Tabs, choices, buttons, and links have hover feedback, with reduced-motion support.
- Optional feedback topic chips and a short comment.
- Optional representative agency, contact details, and ID in a collapsed section.
- Anonymous feedback by default. A single email or phone field appears for requested follow-up or assistance; customer name stays optional.
- One Send button with a short information-use notice. Assistance requests also require a short description of the help needed.
- Database-backed submissions, retry protection, reference numbers, and downloadable summaries.

This is a native Next.js application for Vercel with Supabase Postgres, private Supabase Storage, and the existing Gary Supabase staff accounts. Submissions are stored in `customer_connect.customer_submissions`. The page does not automatically email or text representatives. There is no public endpoint for reading customer submissions.

Gary Home uses `GET /api/ratings/home` to include existing and future Housing ratings in its public summary. The endpoint returns only `count` and `totalStars` across feedback and combined submissions with a 1–5 rating. Each submission counts once even when multiple services are selected. The endpoint accepts no filters and excludes help-only requests.

## Run locally

Use Node 24.x and run `npm ci` from the repository root.

For database submissions and staff sign-in, create `.env.local` in the repository root if it does not already exist. Git ignores this file. Add any missing entries and fill in the values for your development project using the [configuration table](#deploy-on-vercel).

```dotenv
DATABASE_URL=
SUPABASE_URL=
SUPABASE_PUBLISHABLE_KEY=
SUPABASE_SECRET_KEY=
```

Use a separate Supabase project to keep development submissions separate from production. Apply migrations explicitly to the selected database, then start Next.js:

```sh
npm run db:migrate
npm run dev
```

Open `http://localhost:3000`. To run the production server locally:

```sh
npm run build
npm start
```

Local and preview builds can run without credentials. To verify the required variable names in your local environment file, run `node --env-file=.env.local scripts/check-config.mjs`. The public QR falls back to the bundled image while Supabase is unavailable. Submissions and staff sign-in require working Supabase configuration.

## Verification

```sh
npm run typecheck
npm run lint
npm test
npm run build
```

The tests run the actual routes and committed migration against embedded Postgres (PGlite), without production credentials. They cover minimal anonymous feedback, conditional contact details, all service areas, validation, duplicate and concurrent submissions, request protections, storage failure, receipts, database access restrictions, staff authentication, QR version conflicts, and exported QR/icon assets. Supabase Auth and Storage HTTP responses are simulated while exercising the real SDK.

## Offline visual preview

```sh
npm run preview:offline
```

Open `outputs/customer-connect-preview.html` in a browser. This standalone file previews the short form, validation, ratings, topic chips, and conditional contact fields. It displays a preview notice and links to the running local site at `http://127.0.0.1:3000/`. Saving a submission requires the running application server and its database; the offline preview does not simulate a successful save.

## Prefill representative details

A shared link can include `rep`, `company`, `repEmail`, `repPhone`, and `repCode` query parameters. Add `service=home`, `service=job`, or `service=paperwork` (comma-separated or repeated for several) to select the service as well. Customers can still edit those details before sending. For example:

```text
/customer?rep=Jamie%20Example&company=Example%20Agency&repCode=REP-001&service=home
```

## Deploy on Vercel

1. Import this Git repository into Vercel with the repository root as Root Directory. `vercel.json` selects Next.js, `npm ci`, `npm run build`, and `.next`; `package.json` selects Node 24.x. Remove any old Vite/Cloudflare build settings in the project.
2. Configure these Vercel environment variables for each environment that needs working APIs:

   | Variable | Value |
   | --- | --- |
   | `DATABASE_URL` | Supabase **transaction pooler** connection URI, usually port 6543, using the `postgres` role. URL-encode the password and include `sslmode=require`. |
   | `SUPABASE_URL` | The existing Gary Auth project's HTTPS URL. |
   | `SUPABASE_PUBLISHABLE_KEY` | Its publishable key or legacy `anon` key, used for staff authentication and membership checks. |
   | `SUPABASE_SECRET_KEY` | Its server-only secret key, used exclusively for private QR Storage. Legacy `SUPABASE_SERVICE_ROLE_KEY` is also supported. |

3. Have an authorized database operator run `npm run db:migrate` against the configured Supabase project and add the approved Connect QR editors before releasing staff access. The command reads `.env.local`, applies `supabase/migrations/*.sql` in a transaction, and tracks filenames and checksums in `customer_connect.schema_migrations`. Repeated runs skip completed migrations.
4. Deploy through Vercel and check `/`, `/customer`, `/staff`, and an authorized submission and staff QR save. Vercel's production build checks the required variable names before building. Use `npm run check:config` to check the same names in an exported release environment. After changing environment variables, redeploy to apply them.

The migration creates a private `customer_connect` schema and the private `customer-connect-qr` bucket. RLS and revoked public grants keep submissions and editor records out of the browser Data API. A restrictive Storage policy prevents existing broad policies from granting browser access to this bucket. Existing Gary Auth users and team membership policies are untouched. Never prefix the database URL or server secret with `NEXT_PUBLIC_`, or put a server secret in the publishable-key field.

No Cloudflare account, Worker bindings, Wrangler, or Vite output is required. The former D1 SQL files in `drizzle/` are retained only as historical references; they are not applied to Postgres. Existing D1 rows and R2 objects are **not copied automatically**: export/import any required data before cutover, converting Unix-second dates to Postgres timestamps, parsing JSON fields, and preserving QR asset keys in the new bucket. A fresh database shows the bundled default QR until staff save a replacement.

Setup references: [Vercel build configuration](https://vercel.com/docs/builds/configure-a-build), [Supabase pooled Drizzle connections](https://supabase.com/docs/guides/database/drizzle), and [Supabase API keys](https://supabase.com/docs/guides/getting-started/api-keys).

## Language and appearance

The EN / VI switch translates the complete form, validation messages, help, information-use notice, and downloaded summaries. The theme button cycles through System, Light, and Dark. System follows the device setting as it changes. Shared URLs such as `?lang=vi&theme=system` take precedence over saved preferences. Switching preserves entered answers.

The Gary network links open `https://garyhome.vn`, `https://visa.garyhome.vn`, and `https://jobs.garyhome.vn` in separate tabs.

## Staff QR management

`/staff` uses the shared Supabase Auth accounts. QR access requires an active assignment in `public.customer_connect_qr_editors` for the authenticated user's UUID. The same authenticated client checks the assignment through RLS on each request. MFA-enabled accounts must complete verification.

An authorized database operator sets up approved assignments by adding each user's Auth UUID with `active` set to `true`. Setting `active` to `false` revokes QR access on the next protected request. The migration starts with an empty editor table. Signed-in users can read their own active assignment and database operators manage assignments.

Staff can generate a branded QR for an HTTPS destination or upload a static PNG up to 1 MB, with each side between 100 and 2,048 pixels. Before storage, the server decodes the image and checks for a single readable QR matching the entered HTTPS destination. Staff should scan the preview before saving.

Images are stored in the private Supabase `customer-connect-qr` bucket. The current pointer and last editor are stored in `customer_connect.site_qr_codes`. Public endpoints expose the QR image and destination. Each preview is tied to the version the editor reviewed. Only a confirmed version conflict triggers cleanup of the losing upload. If the server loses the database reply, it rechecks the saved version and image key and retains the image in case it was published.

The QR card displays the destination and enables download after the image loads. It labels the bundled QR as the default for `https://connect.garyhome.vn/customer` when the database or image is unavailable. A versioned download serves the corresponding stored QR and file format. Requests for a missing historical version return 404.

The server uses the publishable key and the user's token for staff authorization. The Storage secret stays on the server for QR image reads and authorized staff writes.

## QR and icon files

- QR: `public/qr/customer-connect.svg` and `public/qr/customer-connect.png`.
- Desktop: `public/favicon.svg`, `public/favicon.ico`, and 16/32/48-pixel PNGs in `public/icons/`.
- Mobile: `public/icons/apple-touch-icon.png` (180), `android-chrome-192.png`, and `android-chrome-512.png`.
- Installation metadata: `public/site.webmanifest`.

`npm run assets:generate` regenerates the assets using the checked-in QR encoder and pinned Sharp dependency. The default QR points to `DEFAULT_QR_DESTINATION` in `lib/qr.ts`; update that destination and regenerate assets if the published customer URL changes. The exported PNG is decoded in the test suite, including its quiet zone, format bits, and Reed-Solomon parity.

The offline preview command also creates `outputs/staff-preview.html` to inspect the bilingual sign-in screen. It cannot sign in to the undeployed application.

## Shared services menu

Customer Connect uses the centrally released Gary apps menu from Home, with a local fallback for unavailable shared assets. Language and theme follow the form, all service links open their external sites, and mobile taps remain active through touch blur. See [`shared/gary-apps/README.md`](shared/gary-apps/README.md) for update and fallback behavior.
