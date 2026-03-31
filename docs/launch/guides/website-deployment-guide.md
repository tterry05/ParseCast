# Website Deployment Guide (Legal + Review URLs)

This guide ensures ParseCast has public website URLs required for store review and trust.

## 1) Target Outcome

- Public HTTPS website is live on your domain.
- Privacy Policy, Terms, and support/contact URLs are accessible and stable.
- Play Console listing references these URLs.

## 2) What must be published first

- `/privacy-policy` (or equivalent path)
- `/terms-and-conditions` (or equivalent path)
- `/support` or a support section with working contact method

Tip:

- Keep page text aligned with in-app legal screens to avoid review discrepancies.

## 3) Hosting options

### Option A: EAS Hosting (if using Expo web stack)

Commands:

1. `npx expo export -p web`
2. `npx eas-cli@latest deploy --prod`

### Option B: External hosting (Vercel/Netlify/Cloudflare/etc.)

- Deploy exported/static site.
- Configure custom domain and HTTPS.
- Ensure no auth wall blocks legal pages.

## 4) Domain and DNS checklist

- Domain points to hosting provider correctly.
- SSL certificate active.
- `www` and apex redirect strategy decided.
- Final canonical URL chosen for Play listing.

## 5) Copilot implementation checklist (code + ops)

- Add/update web routes/pages for legal and support.
- Ensure pages are crawlable and not hidden behind app auth.
- Add lightweight uptime checks for legal URLs.
- Document final public URLs in launch docs and store submission notes.

## 6) QA checklist

- Privacy page loads publicly in incognito.
- Terms page loads publicly in incognito.
- Support email/contact path works.
- Mobile and desktop formatting is readable.
- URLs remain stable across deploys.

## 7) Launch completion criteria (Website)

- Public legal/support URLs are live and inserted into Play Console.
- Content matches in-app legal text and privacy declarations.
