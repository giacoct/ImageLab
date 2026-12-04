/**
 * The text a QR code holds, as phones read it: a Wi-Fi network to join, an
 * email to write, a number to call or text, a contact to save, a place to
 * find on a map, or just the text typed. Each says what's missing.
 */

export interface Wifi {
  ssid: string;
  password: string;
  security: "WPA" | "WEP" | "nopass";
  hidden: boolean;
}

/** The text a phone reads as a Wi-Fi network to join. */
export function wifiText({ ssid, password, security, hidden }: Wifi): string {
  if (!ssid) throw new Error("Type the network's name.");
  if (security !== "nopass" && !password)
    throw new Error("Type the network's password.");
  // Backslash before the characters the format uses.
  const escape = (text: string) => text.replace(/[\\;,:"]/g, "\\$&");
  const fields = [`T:${security}`, `S:${escape(ssid)}`];
  if (security !== "nopass") fields.push(`P:${escape(password)}`);
  if (hidden) fields.push("H:true");
  return `WIFI:${fields.join(";")};;`;
}

export interface Email {
  to: string;
  subject: string;
  body: string;
}

/** An email to write, as a `mailto:` link with its subject and message. */
export function emailText({ to, subject, body }: Email): string {
  if (!to.trim()) throw new Error("Type the email address.");
  const query = [
    ["subject", subject],
    ["body", body],
  ]
    .filter(([, value]) => value)
    .map(([key, value]) => `${key}=${encodeURIComponent(value)}`)
    .join("&");
  return `mailto:${to.trim()}${query ? `?${query}` : ""}`;
}

/** A phone number as dialled: digits and +, * and #, without the spaces and dashes typed. */
function dialled(number: string): string {
  if (!number.trim()) throw new Error("Type the phone number.");
  const digits = number.replace(/[^\d+*#]/g, "");
  if (!/\d/.test(digits)) throw new Error("The phone number has no digits.");
  return digits;
}

/** A number to call. */
export function phoneText(number: string): string {
  return `tel:${dialled(number)}`;
}

/** A text message to send, written for the number. */
export function smsText(number: string, message: string): string {
  return `SMSTO:${dialled(number)}:${message}`;
}

export interface Contact {
  firstName: string;
  lastName: string;
  phone: string;
  email: string;
  organization: string;
  website: string;
}

/** A contact to save, as a vCard 3.0 (RFC 2426) with the fields filled in. */
export function contactText(contact: Contact): string {
  const first = contact.firstName.trim();
  const last = contact.lastName.trim();
  if (!first && !last) throw new Error("Type the contact's name.");
  // Backslash before the characters the format uses; a new line as \n.
  const escape = (text: string) =>
    text
      .trim()
      .replace(/[\\;,]/g, "\\$&")
      .replace(/\r?\n/g, "\\n");
  const lines = [
    "BEGIN:VCARD",
    "VERSION:3.0",
    `N:${escape(last)};${escape(first)};;;`,
    `FN:${escape([first, last].filter(Boolean).join(" "))}`,
  ];
  if (contact.organization.trim())
    lines.push(`ORG:${escape(contact.organization)}`);
  if (contact.phone.trim())
    lines.push(`TEL;TYPE=CELL:${dialled(contact.phone)}`);
  if (contact.email.trim()) lines.push(`EMAIL:${escape(contact.email)}`);
  // A link, not text: written as it is, on one line.
  const website = contact.website.replace(/[\r\n]/g, "").trim();
  if (website) lines.push(`URL:${website}`);
  lines.push("END:VCARD");
  return lines.join("\r\n");
}

/**
 * A place, an address or coordinates, as a Google Maps link: phones open it
 * in their maps app or browser, where a `geo:` one doesn't always open.
 */
export function placeText(place: string): string {
  if (!place.trim()) throw new Error("Type an address or coordinates.");
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(place.trim())}`;
}
