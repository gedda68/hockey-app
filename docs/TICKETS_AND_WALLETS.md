# Event tickets, wallet passes and postage

## Tickets
Every place sold on an event product becomes a ticket with an unguessable code. The ticket page is `/ticket/{code}` (linked from the order email and the order page) and shows a QR code that contains that link. At the door, open **Shop and events, Tickets and door**, scan the QR code with a phone camera or a USB/Bluetooth scanner (it types the link into the box), and press Enter. The door sees one of:
- **OK**, with the name and ticket type. If the order isn't paid yet it says take payment; if the price depended on age it says check ID and shows the date of birth that was entered.
- **Already used**, with the time. A ticket can only be let in once, even from two doors at the same moment.
- **Not valid**, if the order was cancelled or refunded (tickets are voided automatically).

Ages come from the date of birth entered at purchase, worked out on the day of the event. It is still what the buyer typed, which is why age-based tickets show a "check ID" prompt at the door.

## Wallet passes
Each wallet button appears on the ticket page only when that wallet is set up. Add these environment variables to switch them on:

| Wallet | Variables | You need |
|--------|-----------|----------|
| Apple Wallet | `APPLE_PASS_TYPE_ID`, `APPLE_TEAM_ID`, `APPLE_PASS_SIGNER_CERT`, `APPLE_PASS_SIGNER_KEY` (PEM, base64), `APPLE_PASS_KEY_PASSPHRASE` (if any), `APPLE_WWDR_CERT` (Apple's WWDR certificate, PEM, base64) | An Apple Developer account, a Pass Type ID and its certificate |
| Google Wallet (Android) | `GOOGLE_WALLET_ISSUER_ID`, `GOOGLE_WALLET_SERVICE_ACCOUNT_EMAIL`, `GOOGLE_WALLET_PRIVATE_KEY` | A Google Wallet issuer account and a service account with the Wallet Objects API enabled |
| Samsung Wallet | `SAMSUNG_WALLET_CERTIFICATE_ID`, `SAMSUNG_WALLET_PARTNER_ID`, `SAMSUNG_WALLET_CARD_ID`, `SAMSUNG_WALLET_PRIVATE_KEY` | An approved Samsung Wallet partner account and a ticket card template. Not tested against Samsung's service; check the attribute names against your approved template. Samsung phones can also use Google Wallet. |

The Google and Samsung buttons open the wallet's own "add" page. The Apple button downloads a signed `.pkpass`. The pass icon is a plain navy square; swap `lib/shop/walletAssets.ts` for your own artwork.

## Postage
**Shop and events, Postage**: add zones (a set of states, or "everywhere else") with a price for each weight band, and an optional price per extra kilogram above the top band. Set each product's weight when you edit it. The buyer sees the postage as soon as they enter their state and postcode. With nothing set, each product's flat postage fee is used. Set `AUSPOST_API_KEY` to offer Australia Post's live prices (with the table as a backup).

## Product photos
Upload up to six photos per product when you edit it. They are shrunk in the browser, checked on the server (real images only, 3 MB limit) and kept in the database, so they work on any host. The first photo is the main one.
