# Launch checks

Use the sections that apply to this app.

## Secrets
- Secrets in source, or in variables sent to the browser (`NEXT_PUBLIC_`, `VITE_`, `EXPO_PUBLIC_`, `REACT_APP_`).
- `.env` tracked by git. Was it ever committed? `git log --all --oneline -- .env` shows commits without showing contents.
- Secrets or personal data written to logs or returned in error messages.
- A mobile app bundle is public. Any secret inside it is exposed.

## Login and ownership
- Each private route checks login **on the server**. Hiding a button or redirecting in the browser does not count.
- Each read, update and delete by ID checks that the record belongs to the user or their team.
- Admin actions check the role on the server, from a source the user cannot edit.
- Server actions and RPC functions are public endpoints too.
- User ID, role and price come from the session or database, never from the request body.
- Password reset links expire and work once. Session cookies are `HttpOnly`, `Secure` and `SameSite`.

## Database
- Supabase: row level security is on for every exposed table, and policies are not simply `true`. Check views, storage buckets and `security definer` functions.
- Firebase: no `allow read, write: if true`, and no rule that only checks for any signed-in user when data is private.
- No SQL or NoSQL queries built by joining user input.
- Local migration or rules files may differ from the live database. Say which you read.

## Payments
- The server sets the price.
- Webhooks verify the provider's signature and handle the same event arriving twice.
- Access is granted from a verified payment, not from reaching the success page.

## Input and uploads
- User content is not rendered as raw HTML without cleaning.
- Uploads limit size and type, and use names the server generates.
- Server code that fetches a user-supplied URL cannot reach internal addresses.
- User input never reaches a shell command or file path unchecked.

## Abuse and cost
- Rate limits on login, signup, password reset, email or SMS sending, and AI calls.
- AI endpoints require login or have a strict spending cap.
- CORS does not allow any origin together with credentials.

## Dependencies and settings
- If a lockfile exists, run the package manager's audit command without its fix option. Report only issues that affect how this app uses the package.
- Debug mode, test accounts, seed passwords and sample admin users are off in production.

## Mobile layout and basics
- If the project can run locally and a browser tool is available, view key pages at 375 px wide. Look for sideways scrolling, cut-off text and buttons that cannot be reached.
- Otherwise review the code for fixed widths and a missing viewport tag, and list the layout as not checked on screen.
- Forms show errors, and a failed request does not leave a blank page.
- If the app collects personal data, there is a privacy page and a way to request deletion.
