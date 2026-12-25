# Baari

**Booking WhatsApp par, diary phone mein.** A free booking link and appointment diary for beauty parlours,
salons, barbers and mehndi artists in Pakistan.

- The owner sets services (price, minutes), opening hours and the weekly day off, and gets a booking link for the Instagram bio or WhatsApp status
- The client picks services, a day (next 14 days) and a free time slot, and sends the request to the salon's WhatsApp
- The WhatsApp message carries an "add to diary" link: the owner taps it and the booking appears in the diary, with a clash warning and a one-tap "suggest another time" message
- Day view: appointments, expected money, done, earnings, no-shows; confirm and reminder messages in one tap; tomorrow's reminder list
- Walk-in / phone bookings, edit, status (request, confirmed, done, no-show, cancelled), delete
- Backup and restore (JSON), CSV export, example salon, no signup, data stays in the browser on the owner's phone

Limitations: there is no server, so the client page cannot see which slots are already taken. Every booking is a request the owner confirms.
Messages open in WhatsApp; nothing is sent automatically.

## Tests

```
node --test tests/core.test.js
```
