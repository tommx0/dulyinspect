// Datenschutzhinweise der App – erscheinen unter #/datenschutz, solange der Betreiber keinen eigenen Text hinterlegt hat, und
// dienen unter Einstellungen → Impressum und Datenschutz als Vorlage. Format wie Impressum/Datenschutz (siehe bloecke in rechtstext.ts).
// Der Text gilt für jede Instanz (Einzelinstanz beim Kunden, gehosteter Mandant): nur Aussagen über die App selbst. Was nur der
// Betreiber weiß (Serverstandort, Dienstleister, Server-Protokolle, Fristen), steht dort als seine Sache.
// Bei Änderungen an Mailversand, Gerätespeicher, Protokollierung oder Verschlüsselung beide Sprachen nachziehen.
import { LIZENZ_LINK } from './entwickler'
import { sprache, type Sprache } from './sprache'

const DE = (lizenz: boolean) => `# Das Wichtigste in Kürze
- Kunden, Objekte, Prüfungen, Fotos und Protokolle liegen auf dem Server, auf dem diese App läuft. Zum Arbeiten ohne Netz liegt ein Teil davon zusätzlich auf dem Gerät des Prüfers.
- Im Browser verbindet sich die App nur mit diesem Server. Sie setzt keine Cookies, verwendet keine Werbe-, Tracking- oder Analysedienste und lädt keine Schriften, Skripte oder andere Inhalte von Dritten.
- Die App übermittelt von sich aus keine Nutzungsstatistiken und keine Fehlerberichte an den Entwickler der Software.
- E-Mails verschickt der Server nur, wenn ein Administrator den Mailversand eingerichtet hat.

# Verantwortlicher
Verantwortlich für die Datenverarbeitung ist das Unternehmen, das diese App einsetzt und Ihnen das Benutzerkonto eingerichtet hat. Name, Anschrift und Kontaktdaten stehen im Impressum, das unten auf jeder Seite verlinkt ist.

# Wo die Daten liegen
Datenbank, Benutzerkonten und Dateien (Fotos, Unterschriften, Protokolle, Unterlagen der Anlagen) liegen auf dem Server, auf dem diese App läuft. Wo er steht, legt der Verantwortliche fest. Betreibt ein Dienstleister den Server, verarbeitet er die Daten im Auftrag des Verantwortlichen (Art. 28 DSGVO). Welche Dienstleister das sind, erfahren Sie beim Verantwortlichen.

# Welche Daten verarbeitet werden
- Aufruf der App: Ihr Browser überträgt technisch notwendige Verbindungsdaten an den Server, zum Beispiel IP-Adresse, Zeitpunkt und Browserkennung.
- Benutzerkonto: Name, E-Mail-Adresse, Rolle und Sachkundenachweise. Das Passwort wird nur als Hash gespeichert. Bei Zwei-Faktor-Anmeldung kommt der Geheimschlüssel für die Authenticator-App hinzu.
- Anmeldung: Zeitpunkt, IP-Adresse und Browserkennung. Bei „Passwort vergessen“ speichert der Server zum Schutz vor Missbrauch Prüfsummen der E-Mail-Adresse und der IP-Adresse.
- Prüfungen: Kunden, Objekte, Anlagen, Ergebnisse, Messwerte, Mängel und Fotos, dazu Namen und Unterschriften der Prüfer und gegebenenfalls des Kundenvertreters. Daraus entstehen die Prüfprotokolle als PDF.
- Ansprechpartner bei Kunden: Name, Telefonnummer und E-Mail-Adresse, außerdem Zugangshinweise zu Objekten.
- Änderungsprotokoll und Logdateien: wer wann welche Daten angelegt, geändert oder gelöscht hat, mit den vorherigen und den neuen Werten.
- Fehlerprotokoll: technische Meldung, betroffene Seite, App-Version, Browserkennung und Benutzer.
- ${lizenz ? 'Nutzungs- und Lizenzbedingungen: welcher Administrator sie wann für welche App-Version bestätigt hat.' : 'Hinweis zur Lizenz: welcher Administrator ihn wann für welche App-Version zur Kenntnis genommen hat.'}

Fotos sollen nur Anlagen, Bauteile und Mängel zeigen. Bitte achten Sie darauf, dass keine Personen erkennbar sind.

# Zwecke und Rechtsgrundlagen
Die Daten dienen dazu, Prüfungen durchzuführen, zu dokumentieren und nachzuweisen, den Zugang zur App zu sichern und Fehler zu beheben. Rechtsgrundlage ist in der Regel Art. 6 Abs. 1 lit. b DSGVO (Erfüllung der Prüfaufträge und des Arbeitsverhältnisses der Prüfer) sowie Art. 6 Abs. 1 lit. f DSGVO. Das berechtigte Interesse liegt im Nachweis der Prüfungen und im sicheren Betrieb der App.

# Speicherung auf Ihrem Gerät
Damit Sie auch ohne Netz prüfen können, speichert die App im Browser die Programmdateien, Ihre Anmeldung, Einstellungen, die geladenen Objekte und Prüfungen einschließlich Fotos und noch nicht übertragene Eingaben. Bei eingeschalteter Verschlüsselung liegt dort auch der Schlüssel. Diese Speicherung ist für die Funktion der App unbedingt erforderlich (§ 25 Abs. 2 Nr. 2 TDDDG).

Abgeschlossene und übertragene Prüfungen entfernt die App ab dem Folgetag vom Gerät, Objekte nach 7 Tagen ohne Nutzung. Wenn Sie sich abmelden, löscht sie die Prüfdaten auf dem Gerät. Endet die Anmeldung von selbst, während noch Eingaben zu übertragen sind, bleiben die Prüfdaten bis zur nächsten Anmeldung gespeichert. Den Schlüssel können Sie beim Abmelden mitlöschen.

# Kamera
Die App nutzt die Kamera nur zum Scannen von Codes und zum Aufnehmen von Fotos, und nur, wenn Sie es erlauben. Beim Scannen wertet allein Ihr Gerät das Kamerabild aus, es wird weder gespeichert noch übertragen. Ihren Standort fragt die App nicht ab, und Standortangaben in Fotos entfernt sie vor dem Speichern.

# E-Mails
Ist der Mailversand eingerichtet, sendet der Server über den dort eingetragenen Mailserver Links zum Zurücksetzen des Passworts, Statusberichte sowie Meldungen zu kritischen und überfälligen Prüfungen und zu Fehlern der App. Wer Berichte und Meldungen erhält, legt der Administrator fest. Statusberichte nennen Anlagen, Ergebnisse und Namen der Prüfer. Kunden und Objekte nennen sie nur, wenn die Verschlüsselung nicht eingeschaltet ist.

# Empfänger
Die App selbst gibt keine Prüfdaten an Dritte weiter. Prüfprotokolle sind für den Kunden bestimmt, bei dem geprüft wurde. Für eine Fernwartung kann ein Administrator einen Supportzugang für 60 oder 120 Minuten freischalten, sonst ist dieser gesperrt.

# Speicherdauer
- Prüfdaten, Protokolle, Änderungsprotokoll und Logdateien löscht die App nicht nach einer festen Frist. Wie lange sie aufbewahrt werden, legt der Verantwortliche nach den geltenden Nachweis- und Aufbewahrungspflichten fest.
- Die Bilddateien der Unterschriften löscht die App, sobald das Protokoll gespeichert ist. Im Protokoll bleiben die Unterschriften enthalten.
- Deaktivierte Benutzerkonten bleiben bestehen, solange Prüfungen und Protokolle auf sie verweisen.
- Einträge im Fehlerprotokoll, die älter als 90 Tage sind, löscht die App beim nächsten neuen Eintrag.

# Sicherheit
Daten sehen nur angemeldete Benutzer im Rahmen ihrer Rolle, das prüft der Server bei jedem Zugriff. Administratoren können eine Zwei-Faktor-Anmeldung vorschreiben. Ist die Verschlüsselung eingeschaltet, verschlüsselt schon der Browser Namen, Adressen und Kontaktdaten von Kunden und Objekten sowie Fotos, Unterschriften und Protokolle. Auf dem Server sind sie dann nicht lesbar.

# Ihre Rechte
Sie haben das Recht auf Auskunft, Berichtigung, Löschung, Einschränkung der Verarbeitung und Datenübertragbarkeit (Art. 15 bis 18 und 20 DSGVO). Verarbeitungen, die auf Art. 6 Abs. 1 lit. f DSGVO beruhen, können Sie aus Gründen widersprechen, die sich aus Ihrer besonderen Situation ergeben (Art. 21 DSGVO). Wenden Sie sich dazu an den Verantwortlichen. Außerdem können Sie sich bei einer Datenschutz-Aufsichtsbehörde beschweren (Art. 77 DSGVO).

Ohne die Angaben zum Benutzerkonto ist keine Anmeldung möglich. Automatisierte Entscheidungen nach Art. 22 DSGVO trifft die App nicht.`

const EN = (lizenz: boolean) => `# Key points
- Customers, sites, inspections, photos and reports are stored on the server this app runs on. To allow work without a network connection, part of this data is also stored on the inspector’s device.
- In the browser, the app connects only to this server. It sets no cookies, uses no advertising, tracking or analytics services and loads no fonts, scripts or other content from third parties.
- The app does not send usage statistics or error reports to the software developer on its own.
- The server sends emails only if an administrator has set up email delivery.

# Controller
The controller responsible for data processing is the company that uses this app and set up your user account. Its name, address and contact details are in the legal notice, which is linked at the bottom of every page.

# Where the data is stored
The database, user accounts and files (photos, signatures, reports, system documents) are stored on the server this app runs on. The controller decides where it is located. If a service provider operates the server, it processes the data on behalf of the controller (Art. 28 GDPR). The controller can tell you which service providers are involved.

# Which data is processed
- Opening the app: your browser sends technically necessary connection data to the server, such as IP address, time and browser identification.
- User account: name, email address, role and proof of competence. The password is stored only as a hash. With two-factor authentication, the secret key for the authenticator app is stored as well.
- Login: time, IP address and browser identification. For “Forgot password”, the server stores checksums of the email address and the IP address to prevent abuse.
- Inspections: customers, sites, systems, results, measured values, defects and photos, plus names and signatures of the inspectors and, where applicable, of the customer’s representative. The inspection reports (PDF) are created from this data.
- Contacts at customers: name, phone number and email address, as well as access notes for sites.
- Change log and log files: who created, changed or deleted which data and when, including the previous and new values.
- Error log: technical message, page concerned, app version, browser identification and user.
- ${lizenz ? 'Terms of use and licence terms: which administrator confirmed them, when and for which app version.' : 'Licence notice: which administrator acknowledged it, when and for which app version.'}

Photos should show only systems, components and defects. Please make sure that no people are recognisable.

# Purposes and legal bases
The data is used to carry out, document and prove inspections, to secure access to the app and to fix errors. The legal basis is usually Art. 6(1)(b) GDPR (performance of inspection contracts and of the inspectors’ employment contracts) and Art. 6(1)(f) GDPR. The legitimate interest lies in proving that inspections were carried out and in operating the app securely.

# Storage on your device
So that you can carry out inspections without a network connection, the app stores the following in the browser: the program files, your login, settings, the loaded sites and inspections including photos, and entries not yet transferred. If encryption is switched on, the key is stored there too. This storage is strictly necessary for the app to work (in Germany: Section 25(2) no. 2 TDDDG).

The app removes completed and transferred inspections from the device from the following day, and sites after 7 days without use. When you log out, it deletes the inspection data on the device. If your login ends by itself while entries are still waiting to be transferred, the inspection data stays on the device until the next login. You can choose to delete the key when logging out.

# Camera
The app uses the camera only to scan codes and take photos, and only if you allow it. When scanning, the camera image is evaluated on your device alone and is neither stored nor transferred. The app does not request your location, and it removes location data from photos before saving them.

# Emails
If email delivery is set up, the server uses the configured mail server to send password reset links, status reports, and notifications about critical and overdue inspections and app errors. The administrator decides who receives reports and notifications. Status reports contain systems, results and names of inspectors. They name customers and sites only if encryption is not switched on.

# Recipients
The app itself does not pass inspection data on to third parties. Inspection reports are intended for the customer whose site was inspected. For remote maintenance, an administrator can unlock a support account for 60 or 120 minutes; otherwise it is locked.

# Retention
- The app does not delete inspection data, reports, the change log or log files after a fixed period. The controller decides how long they are kept, based on the applicable documentation and retention obligations.
- The app deletes the image files of signatures as soon as the report has been saved. The signatures remain part of the report.
- Deactivated user accounts are kept as long as inspections and reports refer to them.
- Entries in the error log that are older than 90 days are deleted when the next new entry is added.

# Security
Only logged-in users can see data, within the limits of their role; the server checks this on every access. Administrators can require two-factor authentication. If encryption is switched on, the browser encrypts names, addresses and contact details of customers and sites as well as photos, signatures and reports before they are sent. They are then not readable on the server.

# Your rights
You have the right to access, rectification, erasure, restriction of processing and data portability (Art. 15 to 18 and 20 GDPR). You can object to processing based on Art. 6(1)(f) GDPR on grounds relating to your particular situation (Art. 21 GDPR). To do so, please contact the controller. You can also lodge a complaint with a data protection supervisory authority (Art. 77 GDPR).

You cannot log in without the user account data. The app does not make automated decisions within the meaning of Art. 22 GDPR.`

/** lizenz: Fassung mit Bestätigung der Lizenzbedingungen (nicht die freie Fassung, siehe LIZENZ_LINK) */
export function datenschutzVorgabe(s: Sprache = sprache(), lizenz = !LIZENZ_LINK): string {
  return (s === 'en' ? EN : DE)(lizenz)
}
