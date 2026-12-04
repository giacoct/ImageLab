import { describe, expect, it } from "vitest";

import {
  contactText,
  emailText,
  phoneText,
  placeText,
  smsText,
  wifiText,
} from "./qr-content";

describe("wifiText", () => {
  it("writes the network as phones read it, escaping what the format uses", () => {
    expect(
      wifiText({
        ssid: 'Home;"5G"',
        password: "a\\b:c,d",
        security: "WPA",
        hidden: false,
      }),
    ).toBe('WIFI:T:WPA;S:Home\\;\\"5G\\";P:a\\\\b\\:c\\,d;;');
    expect(
      wifiText({
        ssid: "Cafe",
        password: "x",
        security: "nopass",
        hidden: true,
      }),
    ).toBe("WIFI:T:nopass;S:Cafe;H:true;;");
  });

  it("asks for what's missing", () => {
    const wifi = {
      ssid: "",
      password: "",
      security: "WPA",
      hidden: false,
    } as const;
    expect(() => wifiText(wifi)).toThrow("network's name");
    expect(() => wifiText({ ...wifi, ssid: "Home" })).toThrow("password");
  });
});

describe("emailText", () => {
  it("writes a mailto link, with the subject and message encoded", () => {
    expect(emailText({ to: " ann@example.com ", subject: "", body: "" })).toBe(
      "mailto:ann@example.com",
    );
    expect(
      emailText({
        to: "ann@example.com",
        subject: "Hi & bye",
        body: "Line 1\nÈ ok?",
      }),
    ).toBe(
      "mailto:ann@example.com?subject=Hi%20%26%20bye&body=Line%201%0A%C3%88%20ok%3F",
    );
    expect(() => emailText({ to: " ", subject: "x", body: "" })).toThrow(
      "email address",
    );
  });
});

describe("phoneText and smsText", () => {
  it("keep the number as dialled, without what's typed to read it", () => {
    expect(phoneText("+39 (02) 123-45.67")).toBe("tel:+39021234567");
    expect(smsText("+1 555 0100", "On my way: 5 min")).toBe(
      "SMSTO:+15550100:On my way: 5 min",
    );
    expect(() => phoneText(" - ")).toThrow("phone number");
    expect(() => smsText("", "hi")).toThrow("phone number");
  });
});

describe("contactText", () => {
  const empty = {
    firstName: "",
    lastName: "",
    phone: "",
    email: "",
    organization: "",
    website: "",
  };

  it("writes a vCard with the fields filled in, escaped", () => {
    expect(
      contactText({
        ...empty,
        firstName: "Ann",
        lastName: "Lee; Jr.",
        phone: "+1 555 0100",
        organization: "Acme, Inc.",
      }).split("\r\n"),
    ).toEqual([
      "BEGIN:VCARD",
      "VERSION:3.0",
      "N:Lee\\; Jr.;Ann;;;",
      "FN:Ann Lee\\; Jr.",
      "ORG:Acme\\, Inc.",
      "TEL;TYPE=CELL:+15550100",
      "END:VCARD",
    ]);
    expect(contactText({ ...empty, firstName: "Ann" })).toContain("FN:Ann\r\n");
  });

  it("asks for a name", () => {
    expect(() => contactText({ ...empty, phone: "123" })).toThrow("name");
  });

  it("writes the website as a link, not escaped as text", () => {
    expect(
      contactText({
        ...empty,
        firstName: "Ann",
        website: " https://example.com/a,b;c\n",
      }),
    ).toContain("\r\nURL:https://example.com/a,b;c\r\n");
  });

  it("says when a phone number has no digits", () => {
    expect(() =>
      contactText({ ...empty, firstName: "Ann", phone: "n/a" }),
    ).toThrow("The phone number has no digits.");
  });
});

describe("placeText", () => {
  it("links to the place on a map, address or coordinates", () => {
    expect(placeText(" 45.4642, 9.19 ")).toBe(
      "https://www.google.com/maps/search/?api=1&query=45.4642%2C%209.19",
    );
    expect(placeText("Piazza del Duomo, Milano")).toContain(
      "query=Piazza%20del%20Duomo%2C%20Milano",
    );
    expect(() => placeText("")).toThrow("address or coordinates");
  });
});
