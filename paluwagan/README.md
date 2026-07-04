# Paluwagan System
**Vanilla HTML/CSS/JS + Google Apps Script + Google Sheets**

A community savings (paluwagan) web app with two roles:

| | Member | Admin |
|---|---|---|
| See own total contributed | ✅ | ✅ (all members) |
| See own withdrawal date | ✅ | ✅ (all, editable) |
| See who withdraws next | ✅ name + date only, **no amount** | ✅ |
| Add hulog (contribution) | — | ✅ |
| Deduct on withdrawal | — | ✅ (blocked if amount > balance) |
| Create member accounts | — | ✅ (no public sign-up) |
| Contribute own hulog / join the pool | ✅ | ✅ (admin appears as their own card) |

**Admins can join the pool too.** On the admin dashboard the logged-in admin
shows up as their own participant card (marked *You*), so they can record their
own hulog, take a withdrawal turn, and have their balance counted in the total
pool. An admin only enters the withdrawal rotation once they set their own
withdrawal date — admins who don't contribute are unaffected.

The Google Sheet **is** the database. Balances are always computed from the
`Transactions` ledger (HULOG − WITHDRAWAL), so the sheet is the single source of truth
and can be audited or corrected directly.

---

## Setup (about 5 minutes)

1. **Create a new Google Sheet** (any name, e.g. "Paluwagan DB").
2. **Extensions → Apps Script.**
3. Replace the default code with **`Code.gs`**.
4. **File → New → HTML file**, name it exactly **`Index`**, paste in **`Index.html`**.
5. In the editor toolbar, select the function **`setupPaluwagan`** and click **Run**.
   Authorize when prompted. This creates:
   - `Members` and `Transactions` sheets with headers
   - a random salt for password hashing
   - a default admin: **`admin` / `admin123`**
   - three sample members (`maria/maria123`, `jose/jose123`, `ana/ana123`) — delete their rows anytime
6. **Deploy → New deployment → Web app.**
   - Execute as: **Me**
   - Who has access: **Anyone with the link**
7. Open the web app URL, log in as `admin`, and you're live.

> ⚠️ **Change the admin password immediately:** in the `Members` sheet you can't
> type a plain password (it's hashed). Instead, in the Apps Script editor run this
> once in a temporary function, then paste the result into the admin's
> `PasswordHash` cell:
> ```js
> function newAdminHash(){ Logger.log(hashPassword_('admin','YOUR-NEW-PASSWORD')); }
> ```

## Daily use

- **Admin** logs in → sees total pool, the next member due to withdraw, and every
  member card with balance, date, **+ Add hulog** and **− Withdraw** buttons.
  Withdrawal dates are edited inline. New members are created from the
  "Add a member" panel at the bottom.
- **Members** log in → see their own total, their withdrawal date (with countdown),
  who is next in line (name and date only — the amount is never exposed to members),
  and their personal ledger history.

## How "next to withdraw" works

The active member with the **earliest withdrawal date that is today or later**.
When every date has passed, the app shows *Cycle complete* — set new dates to
start the next round.

## Sheet reference

**Members**
`Username | PasswordHash | FullName | Role (admin/member) | WithdrawalDate (yyyy-mm-dd) | Active (YES/NO)`
Set `Active` to `NO` to lock someone out without deleting their history.

**Transactions**
`Timestamp | Username | Type (HULOG/WITHDRAWAL) | Amount | RecordedBy | Note`
Appended automatically; never edited by the app. You may add manual correction
rows directly in the sheet if ever needed.

## Security notes (honest scope)

- Passwords are salted SHA-256 hashes — never stored in plain text.
- Login issues a 6-hour session token held in Apps Script CacheService.
- All admin endpoints re-verify the token's role server-side.
- This is appropriate for a small trusted paluwagan group. It is **not**
  bank-grade: anyone with edit access to the Google Sheet itself can see and
  change everything, so share the Sheet only with the admin.

## Stack

Vanilla HTML5/CSS3/JS (no frameworks), Google Apps Script, Google Sheets.
Fonts: Fraunces / Public Sans / IBM Plex Mono. Design system: "Listahan" —
deep ledger green, manila paper, and the red margin rule of a classic Filipino
ruled notebook.
