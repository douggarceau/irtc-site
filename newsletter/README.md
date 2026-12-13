# Enclave newsletter

Subscribers choose cancer types, kinds of research and daily or weekly delivery. Each issue contains only:

1. Records first indexed by Enclave since the subscriber's last issue that match those choices, each linked to its original source.
2. One featured study, chosen by level of evidence among studies matching the subscriber's cancer types, and never repeated for that subscriber.

No issue is sent when nothing new matches.

## How it runs

| Step | Where | Schedule |
|---|---|---|
| Collect and screen PubMed, ClinicalTrials.gov, Europe PMC and NIH RePORTER records | `scripts/refresh.py` in GitHub Actions | 04:17, 10:17, 16:17, 22:17 UTC |
| Track first-indexed dates, check source links, confirm featured articles in PubMed (drops retracted or unconfirmed records), write `data/newsletter/digest.json` | `scripts/newsletter.py` in the same workflow | same |
| Store subscriptions, confirm by email, manage and unsubscribe by link | `newsletter/worker.js` (Cloudflare Worker + Workers KV) | on request |
| Build each subscriber's issue and send it | `newsletter/worker.js` + `newsletter/compose.js` | every 10 minutes, 11:00–13:50 UTC |

The digest is public and holds no subscriber data. Addresses live only in Workers KV and are deleted on unsubscribe. Unconfirmed sign-ups expire after 7 days. The service skips sending if the digest is more than 36 hours old.

## Activation

The sign-up panel stays hidden until `newsletter/config.json` names the service address. To activate:

1. Create a Workers KV namespace and put its id in `wrangler.toml`.
2. Choose a mail sender and set `MAIL_PROVIDER` and `MAIL_FROM`:
   * `cloudflare`: Cloudflare Email Service. Sending to any address needs the Workers Paid plan. Add the `send_email` binding.
   * `resend` or `brevo`: set the API key as a Worker secret (`RESEND_API_KEY` or `BREVO_API_KEY`).
   The sending domain needs the provider's DNS records (SPF and DKIM).
3. Set the secret `HASH_SECRET` to a long random value.
4. Deploy from this folder with `npx wrangler deploy`, or paste `dist/worker.js` into the dashboard editor.
5. Set `API_URL` to the Worker's address and put the same address in `config.json`.

`GET /health` reports whether mail is configured and the result of the last delivery run, without addresses.

## Tests

* `python -m unittest tests.test_newsletter` checks the digest, verification rules and that no public file contains an email address.
* `node --test newsletter/test/*.test.mjs` runs the service end to end with in-memory storage: sign-up, confirmation, settings, rate limits, delivery, retries, stale data and unsubscribe.
* After editing `compose.js` or `worker.js`, run `node newsletter/build.mjs`.

## Limits

* Free Workers KV allows 1,000 writes a day, about 900 issues a day. Each run sends up to `BATCH` issues (40); 18 runs a day.
* Featured journal articles are described from PubMed metadata (design, journal, authors, links) with a standard limitation for that design. Abstracts are not reproduced.
