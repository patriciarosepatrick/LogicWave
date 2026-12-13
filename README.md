# ReSource

ReSource is an industrial waste-to-resource exchange. The browser app, authenticated JSON API, and matching engine share a database-backed workflow for suppliers, consumers and administrators.

## Start locally

Use Node.js 22.14 or newer in the Node 22 line. From the project folder in Windows PowerShell:

    npm.cmd start

Open http://localhost:3000. Local SQLite and demo data work with Node's built-in modules. Local records are stored in resource.sqlite. Set PORT to use a different port or SQLITE_PATH to use a different database file.

Choose **Sign Up**, complete the industry profile, then select a workspace role. **Sign In** also opens role selection. The original, isolated demo remains available locally. Choose **Explore the demo**, open the consumer workspace, select **Resource Consumer**, then find matches for the Fly ash requirement.

Use **Industry Connections** to find a trading partner and **Inquiry** to send, accept, respond to, or close a conversation. An accepted inquiry allows a participant to start a separate negotiation from **Exchanges**. Both participants must accept exactly the same terms. Once both participants approve the same terms, the status changes to Agreed. The consumer can later confirm receipt and complete the exchange.

## GitHub and Vercel deployment

1. Push the project source to a GitHub repository. Keep .env and local databases out of source control.
2. Import the repository into Vercel as an **Other** project using Node.js 22.x. The checked-in Vercel configuration serves public/ and the Node function at /api/index.
3. Provision a PostgreSQL database and add its connection string as DATABASE_URL in the intended Vercel environments. Use a PostgreSQL connection string with the provider's SSL settings. Configure a separate database for Preview if previews may mutate records. Database tables are initialized on the first request.
4. Install dependencies and generate the npm lockfile with npm install, then commit the lockfile. Local SQLite usage requires no npm install.
5. Deploy and smoke-test the landing page, registration, login and exchange workflow. Demo access is off on Vercel unless ENABLE_DEMO=true is explicitly set.

To create a real administrator, add DATABASE_URL, ADMIN_EMAIL and ADMIN_PASSWORD to a local .env file and use:

    npm.cmd install
    node --env-file=.env admin.js

The password must contain at least 8 characters. Provisioning creates a new account and rejects an email already registered. Set ADMIN_EMAIL and ADMIN_PASSWORD only in the environment running the provisioning command. Vercel only needs DATABASE_URL and optional ENABLE_DEMO.

Vercel configuration reference: https://vercel.com/docs/project-configuration
Vercel environment variables: https://vercel.com/docs/environment-variables

## Matching, exchanges, and existing records

- The matching engine compares existing listing and requirement records. Eligibility requires matching material category and type, acceptable grade and unit price, and enough stock across the proposed contributors. Where specified, physical state, structured composition tags and supply frequency also affect eligibility. Numeric quality is a minimum threshold and named grades match exactly. Additional requirements and product descriptions influence ranking through keyword overlap.
- Compatibility uses actual location, grade, price, quantity coverage and description relevance. Individual and combined recommendations are ranked and capped at 30 per requirement. Matching uses listed city locations or coordinates retained from existing data. Unknown travel distances stay unknown.
- Match cards compare material cost against the consumer's maximum budget. This estimate excludes transport and processing. Potential diversion assumes the listed stock would otherwise be disposed of.
- Only mutual agreement to the same version reserves stock. Changes to any term clear both acknowledgements. The consumer confirms receipt to complete an agreed exchange. Cancelling an agreed exchange releases its reservation.
- Existing listings, requirements and accounts remain in the same database. Legacy connections and old exchange statuses are interpreted by the updated workflow. Existing PDF attachments remain downloadable, and the listing form accepts optional JPG, JPEG, PNG, and WebP images up to 1 MB. Product descriptions are optional. Uploaded photos are served from the listing record to signed-in users.

- Sellers can change availability from Material Listings. Unavailable stock is excluded from marketplace listings and active matches.
- Contact Seller reads the listing owner's profile. Sellers can add an optional phone number from Industry Profile.

## Verification

    npm.cmd run build
    npm.cmd test

Integration tests exercise the API against SQLite, including sign-up and role enforcement, profile updates, image uploads, matching, inquiry acceptance, versioned agreements, receipt, profile deletion, moderation, and legacy records.


