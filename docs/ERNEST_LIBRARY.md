# Ernest Library

The private Far Better Manuals app uses Streamable HTTP POST at
https://ernest.sailfarbetter.com/api/library/mcp. It lists and reads documents
for the server-configured Sail project owner and vessel only. No migration,
copy of the library, embeddings job or trip authorization changes are needed.

## Connect

1. Sign in at https://ernest.sailfarbetter.com/library-key or open docs/ernest-library-key.html locally. Generate a fresh key and save it
   privately. The digest is SHA-256 of the 64 lowercase hex characters as UTF-8.
2. In Vercel, confirm SAIL_PROJECT_OWNER_ID and SAIL_PROJECT_ASSET_ID still
   identify the intended owner and boat. Set ERNEST_LIBRARY_KEY_SHA256 to
   the generated digest for Production only. Redeploy the current main release.
   For isolated testing use a different pair on the fixed preview branch only.
3. Open [Far Better Manuals](https://far-better-manuals.olivetrillium3.chatgpt.site/). Enter the private key and choose **Verify and connect**. Never paste the key, session data or storage links in chat.
4. Ask for a known manual, a short quotation with a physical PDF page, then
   an image check of a known diagram. Compare to the signed-in original.
   Confirm a newly processed document is searchable. Until this passes, live
   access is unverified. Use a test PDF in Preview where originals may be absent.

## Operation

A missing configuration returns 503. Invalid credentials return 401 when
configured. Trip keys cannot be used as library keys. No browser session or
public file-sharing link is required for tool calls. Original links require
website sign-in. Credentials allow reading the whole configured vessel library.
To revoke, remove the digest, redeploy and restrict or remove older deployments
that retained the credential. Disconnect the plugin and replace compromised keys.

Search uses case-insensitive literal phrases in titles, filenames, linked
equipment, processed pages and unverified visual notes. Try alternate spellings.
It returns ten matches at a time. Read text in 10,000-character sections or
request a physical page image from a private PDF up to 20 MiB. The server
renders a JPEG with a longest edge of 1,800 pixels. Inspect the original
when small labels are unclear. Unsupported PDFs may fail to render.
Only the requested results enter the conversation. The plugin cannot update
records. Automatic selection depends on the plugin being enabled for that chat.
