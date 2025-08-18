Usage

1) Place your captured files in the workspace root:
   - payload-1.json
   - session-localstorage-cookies-localsession.json
   - js-payload-1/ (optional) — put all app JS bundles here and run the scanner

2) Scan for likely encryption references:
   npm run scan

3) Attempt decryption using session-derived key guesses:
   npm run decrypt

Notes

- The decrypt script derives a key by hashing sorted session/cookie/localStorage tuples. If your app uses a distinct key derivation (PBKDF2, static key, per-session salt), edit decrypt-payload-1.js to implement it.
- For exact replication, paste the actual encrypt() function from your bundle and mirror the IV/key derivation.

