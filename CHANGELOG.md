# Changelog

Notable changes to the DulyInspect single-instance image, newest first. The version is the app
version in `app/SOURCE`. From 2.91.0 on, each version is published for Intel/AMD as
`ghcr.io/tommx0/dulyinspect:<version>` and as `latest`.

To update, change the image tag (or pull `latest`) and recreate the container. On the first start
with a new version, a full backup is written before anything else starts (see README).

## 2.105.0 – 2026-12-22

One database migration, applied automatically on the first start. Includes 2.104.0, which was not
published separately.

**Please note after updating:** an administrator has to log in once after **every** new version and
acknowledge the licence and usage notes. Until then, the app is paused for inspectors and planners. This
also applies when the container pulls `latest` automatically.

**Licence notes after an update**

- One administrator acknowledges the notes for the whole instance. It is an acknowledgement only: it adds
  no obligations to the AGPL-3.0, and you do not have to accept the licence to run the software.
- Inspectors and planners see that the confirmation is pending and continue automatically afterwards.
  Devices started offline are not paused; entries on the device are kept.
- Name, time, version and licence are recorded (no IP address), see Settings and the log files.

**User guide**

- **Search** at the top of the online guide, with a list of matches and highlighting.
- Long labels and tables now wrap on phones.

## 2.103.0 – 2026-12-21

One database migration, applied automatically on the first start.

**Detector tree**

- **Reorder detectors within their group** by drag and drop, or with Shift + ← / →. The order follows
  the number, so the detectors in between pass their numbers on (5 moved to the place of 2: 2, 3, 4
  become 3, 4, 5). Every move can be undone. Labels already printed keep the old number.

**Backup in the app**

- Backups larger than about 500 MB are split into **several ZIP files**. Select all of them together
  to restore; missing parts are named and can be added later. Older backups still work.
- Files that fail to load are retried. If any are still missing, the app says **"Backup incomplete"**
  and lists them.
- The backup offered before a database update no longer fails when the update adds new tables.

## 2.102.1 – 2026-12-21

No database migration.

- **Edge Functions start without internet access**: their npm packages are part of the image, with fixed
  versions and checksums. Before, the container downloaded them on first use after every update; without
  working DNS, mail settings, user administration and initial setup failed with "Edge Function returned a
  non-2xx status code". Sending mail still needs DNS and access to the mail server.
- If a server function does not respond, the app now says which one and with which HTTP status, instead of
  the technical message.
- The build checks these packages for known vulnerabilities and stops on high or critical ones.

## 2.102.0 – 2026-12-21

File storage for every system, and replacing detectors by scan (2.101.0, not published separately).
Two database migrations, applied automatically on the first start.

**Files**

- Every system has its own **files**: create folders, upload (up to 50 MB per file, also by drag and
  drop), rename, move within the system, delete. Open an object and choose "Files" at the system.
- Uploading a file with the same name adds a **new version**. Deleted files stay in the **trash** for
  30 days.
- **PDFs and images** open inside the app.
- **Inspection reports** appear automatically in a fixed, read-only folder, including existing ones.
- **Exports** of the detector tree (PDF, PNG) and the element list (Excel, CSV) are also stored in the
  folder "Exports" of the system.
- **Files as ZIP** for a system, an object or a customer, with readable folder names.
- Only admins and planners can change files; inspectors can view and download. A network connection is
  required. Executable files are rejected.
- With encryption set up, contents and names are encrypted too.
- Backups made in the app now contain these files and become larger.

**Detectors**

- **Replace a detector**: scan the old one, then the new one. The new detector takes over system, line
  or apartment, number, type and location; the old one is decommissioned. Works during an inspection
  as well, also offline.
- Detector lists, the tree and exports can show active, decommissioned or all detectors.
- Detectors of fire and intrusion alarm systems can carry an optional code. The import reads the
  column "Code" there too.

## 2.100.1 – 2026-12-20

The phone number on QR labels is now optional. No database migration.

- **Phone number**: tick or untick it when printing labels, like company name, address, email and
  website. It is ticked by default for system labels and unticked for detector labels, where it used to
  be printed on formats from 50 mm width.
- An unticked **company name** no longer appears on wide labels either.
- The **tenant code** is still always printed, now after the "do not remove" note or on its own line
  below.

## 2.100.0 – 2026-12-20

More information on the QR labels, a preview, and larger label formats. No database migration.

- **Company details on the label**: choose company name, address, email and website from the company
  details when printing labels. Labels for systems now carry the company name on its own line by
  default; untick it if you do not want that.
- **Custom text** for all labels on the sheet, such as a fault hotline. It is not stored.
- **Font sizes** for company name, custom text and contact details, remembered on the device for each
  label format.
- **Preview** of the label as it will be printed. A note appears if the text does not fit; number,
  designation and phone number are always printed in full.
- **Larger Avery Zweckform formats**: 99.1 × 57, 99.1 × 67.7 (also weatherproof, L4715), 105 × 74,
  99.1 × 93.1, 99.1 × 139 (weatherproof, L4774) and 105 × 148 mm. Make a test print on plain paper
  before using a new format; the page margins are calculated from the label sizes.

## 2.99.1 – 2026-12-19

Privacy information out of the box. No database migration.

- Until you store your own **privacy policy**, the “Datenschutz”/“Privacy” page now shows general
  information in German and English: which data the app processes, where it is stored, what it sends
  and how long it is kept. Until now the page only said “Not provided yet.” Your own text or link
  always takes precedence.
- **Insert template** (Einstellungen → Impressum und Datenschutz) copies this text into the empty
  field, so you can add your details: controller, server location, service providers and retention
  periods. The text has not been reviewed by a lawyer.

## 2.99.0 – 2026-12-19

Symbols for every kind of element in the tree view, and CO₂ extinguishers can be saved. Includes one
database migration (applied automatically on the first start, after the backup).

- **Symbols in the tree view** and in its PDF and PNG export for circuits (230 V blue, 400 V red) and
  fixed appliances, portable appliances, PV strings, smoke and heat vent components, CO₂ extinguishers
  and fire blankets. Until now these showed only their number.
- Fixed: **CO₂ extinguishers** and **CO₂ release devices** (smoke and heat vents) could not be saved;
  the database rejected them.

## 2.98.1 – 2026-12-19

Link to GitHub Sponsors in the header. No database migration.

- The **link to GitHub Sponsors** is now in the header of every page (on phones and tablets as a
  heart icon) instead of on the start page only. The note after a completed inspection stays.
- On narrow phones, the logo shrinks so that the menu button always stays visible.

## 2.98.0 – 2026-12-18

Set the inspection date when entering a handwritten report later. Includes one database migration
(applied automatically on the first start, after the backup).

- **Inspection date** for inspections entered later: above the running inspection, the lead inspector
  sets the day on which the inspection really took place, until completion and also offline. Dates in
  the future are rejected.
- The **next due date** counts from that day. A more recent inspection is not overwritten.
- The **report** states both days ("entered on ..."); signatures keep their real date.
- For a **door system**, the date applies to all doors.
- A wrong date can be corrected after reopening the inspection; the due date is recalculated.
- Fixed: when an administrator released a running inspection, the notice about the door system was
  sometimes missing on the inspector's device.

## 2.97.0 – 2026-12-18

Work instructions in checklists, and deleting or invalidating checklists. Includes three database
migrations (applied automatically on the first start, after the backup).

- **Work instruction** as a new answer type: the item shows the instruction, the inspector answers
  "done without defects" or "done with defects", enters the result as free text and chooses the
  defect level.
- **Delete and invalidate checklists**: checklists that were never released can be deleted; released
  ones can be declared invalid with a reason. New inspections are then blocked until a new version is
  released, running ones can be finished.
- **Import with a choice** for each checklist that already exists: new version, copy or skip.
- Deleting, invalidating, exporting and importing are recorded in the log.
- Fixed: devices with older data started inspections with a checklist version that had been replaced.
- Fixed: texts longer than one page were missing from the PDF report.
- A link to GitHub Sponsors on the start page and after a completed inspection.

## 2.96.0 – 2026-12-18

Detector tree export, and complete data for very large systems. No database migration.

- **Export the detector tree as PDF or PNG**: the buttons above the tree download the whole diagram
  with customer, site, system, date and legend, also offline. The PDF is a vector drawing on A4
  landscape pages; very large systems give several PNG images in a ZIP file.
- **Systems with more than 1000 detectors are complete**: the server returns at most 1000 rows per
  query, so inspections, the offline copy, reports and overviews silently left out the rest. In
  inspections shared by several inspectors, the sync could also remove results from the device.
- Known limit: the defect list still shows at most 1000 entries.

## 2.95.1 – 2026-12-17

Uploads work again after file permissions got lost. No database migration.

- **Repairs file permissions on startup**: if the Storage service cannot use folders or files below
  `storage/` or `storage-xattr/` (data folder copied or restored, permissions applied to subfolders
  on a Synology), uploads failed with `EACCES: permission denied, mkdir …`. Each start now checks
  this and corrects owner and permissions; the container log says so.
- The detector field "Physical address" (fire alarm and intrusion alarm systems) is now called
  **"Bus address"**. Recorded values are kept; the import still reads the previous column names.
- Vite 8.3.7 (security fix for its development server, which the image does not contain).

## 2.95.0 – 2026-12-14

Detectors of fire alarm systems recorded mid-cycle, and maintenance with inspection in one visit.
Includes a database migration (applied automatically on the first start, after the backup).

- **Take over the test status of detectors** (administrators): for detectors already tested before
  the system was recorded, for example according to the previous contractor's report. Choose the
  test type, the date and the source, and tick groups or single detectors. The 25 % rule then
  suggests the untested detectors first. Detector list, tree and test report mark the status as
  "taken over"; the next test in the app replaces it, until then it can be undone. The detector import
  reads a column "Zuletzt geprüft" (last tested).
- **Maintenance including inspection**: a test type that "includes" another one can also ask the
  other type's checklist in the same test (fire alarm template: maintenance includes inspection).
  The report names both checklists with their versions; the due list shows the inspection only once
  if the maintenance is due at most 30 days later.

## 2.94.0 – 2026-12-03

Detector lists of fire alarm and intrusion alarm systems. No database migration.

- **Physical address** per detector (fire alarm and intrusion alarm systems): a text field for the
  loop or bus address at the control panel, for information only. The import reads it from a column
  "Physikalische Adresse", "Busadresse" or "Ringadresse"; a column named only "Adresse" stays the
  detector number.
- **Smoke detectors in intrusion alarm systems**, with the defect reason "dirty".
- **Sounders and beacons** of fire alarm systems split into acoustic, visual and combined
  (sounder beacon), each with its own symbol. Existing ones are shown as "Sounder / beacon (type not
  specified)" and can be assigned one of the three types.

## 2.93.1 – 2026-12-02

Security update of dependencies only. No new features, no database migration.

- **react-router** 8.4.0 → 8.5.3: [GHSA-2rq8-3rm6-2w8f](https://github.com/advisories/GHSA-2rq8-3rm6-2w8f)
  (denial of service during server-side rendering) and
  [GHSA-qhgm-jj2j-75wj](https://github.com/advisories/GHSA-qhgm-jj2j-75wj) (prototype pollution in
  the bundled turbo-stream decoder). Not exploitable in DulyInspect: the app is a single-page app
  without server-side rendering, and the affected code is not part of the delivered bundle.
- **Build time only** (used while building the service worker, not shipped in the image's web app):
  - minimatch 11.0.3 → 11.0.10:
    [GHSA-cf2h-pxjq-68xw](https://github.com/advisories/GHSA-cf2h-pxjq-68xw),
    [GHSA-c859-jr93-m5j4](https://github.com/advisories/GHSA-c859-jr93-m5j4),
    [GHSA-hqmv-qgp3-jx75](https://github.com/advisories/GHSA-hqmv-qgp3-jx75)
  - glob 14.0.3 → 14.0.7: [GHSA-qxr8-q827-836c](https://github.com/advisories/GHSA-qxr8-q827-836c).
    glob stays on 14.x instead of 15.0.0.
  - terser 5.51.2 → 5.51.4: [GHSA-6jpm-p5cq-9q44](https://github.com/advisories/GHSA-6jpm-p5cq-9q44)
    (the build writes no source maps).
- Replaces the Dependabot pull requests #2, #3 and #4. The fix is made in the app source, which
  `sync-app.sh` copies into `app/`.
- Documentation: the guides, README and `docker-compose.yml` describe the published ghcr.io image as
  the recommended way for Intel/AMD. README and SECURITY.md state that DulyInspect is a spare-time
  project with best-effort maintenance.

## 2.93.0 – 2026-11-15

- App: detector tree. Detector lines and detectors as a tree diagram on the element page, with
  create, move and remove plus undo; symbols per detector type; more detector types for fire alarm
  and intrusion alarm systems. No database migration.

## 2.92.0 – 2026-11-13

- App: email. A mail server can be set in the app, "Forgot password?" on the login page, status
  email at a set interval with CSV, error log with notifications.
- Optional mail server of the operator via `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURITY`, `SMTP_USER`,
  `SMTP_PASSWORD`, `SMTP_FROM` (`SMTP_ALLOW_PRIVATE=yes` for a server in the local network). A mail
  key is generated once in `secrets/instance.env`.
- Password reset links are valid for one hour.
- New service `mail-takt`: triggers the status email once an hour.
- New command `reset-admin`: emergency password reset when no other admin can help.

## 2.91.0 – 2026-11-07

- App: licence acceptance records no longer store the IP address or browser identifier (a database
  migration drops both columns).
- First version published on ghcr.io.
- Workflow: actions/checkout 7.0.1 and actions/upload-artifact 7.0.2 (#1).

## 2.90.0 – 2026-11-03

- App is called DulyInspect.
- Edge router: error details only in the container log, no longer in the response to the browser.
- The image file is saved in the classic docker-archive format, which Synology Container Manager
  can import.
- Security policy (SECURITY.md), workflow actions pinned to commit hashes, Dependabot for actions.

## 2.89.0 – 2026-11-03

- First public version: frontend and all backend services in one container, all data in one
  volume, user interface in German and English.
