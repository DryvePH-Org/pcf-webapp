import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";

import { Chewy, type ChewyMood } from "@/components/chewy/chewy";
import MOODS from "@/components/chewy/moods.json";

import { chewyHello, chewyHelps, chewySays } from "@/lib/chewy";
import { HELD, pickQuip, quipsFor, quipText, type QuipMoment } from "@/lib/chewy-quips";

const calm = { waiting: 0, waitingHref: null, receiptsDue: false, night: false };

describe("what Chewy says", () => {
  it("is alert, and points the way, when something waits for you", () => {
    const says = chewySays({ ...calm, waiting: 3, waitingHref: "/liquidations" }, "en");
    expect(says.mood).toBe("alert");
    expect(says.text).toBe("3 things need you.");
    expect(says.link).toEqual({ href: "/liquidations", label: "Show me" });
    expect(chewySays({ ...calm, waiting: 1, waitingHref: "/requests" }, "tl").text).toBe("1 bagay ang naghihintay sa'yo.");
  });

  it("reminds a requester whose cash is out to send receipts, first", () => {
    const says = chewySays({ ...calm, waiting: 2, waitingHref: "/requests", receiptsDue: true }, "en");
    expect(says.mood).toBe("alert");
    expect(says.link?.href).toBe("/advances?stage=out");
  });

  it("naps at night when nothing waits, and only then", () => {
    expect(chewySays({ ...calm, night: true }, "en").mood).toBe("sleepy");
    expect(chewySays({ ...calm, night: true, waiting: 1, waitingHref: "/x" }, "en").mood).toBe("alert");
    expect(chewySays(calm, "en").mood).toBe("idle");
  });
});

describe("Chewy introduces itself and offers help", () => {
  it("says its name, in English and Tagalog", () => {
    expect(chewyHello("en")).toBe("Hi! I'm Chewy, your petty cat assistant.");
    expect(chewyHello("tl")).toContain("Ako si Chewy");
  });

  it("offers each person the shortcuts they use most", () => {
    expect(chewyHelps("requester", "en").map((h) => h.href)).toEqual(["/requests/new", "/advances?stage=out"]);
    expect(chewyHelps("custodian", "en").map((h) => h.href)).toContain("/replenishments");
    expect(chewyHelps("approver", "en").map((h) => h.href)).toContain("/advances");
    expect(chewyHelps("approver", "tl")[0].label).toBe("Bantayan ang mga fund");
  });
});

describe("Chewy's animation", () => {
  // steps(n, jump-none) stops n times, both ends included; one stop per frame lands every stop on a whole frame.
  // One stop fewer left most of them between two frames, so Chewy showed as half of one frame and half of the next.
  it("stops once per frame, on whole frames only", () => {
    for (const [mood, { frames }] of Object.entries(MOODS)) {
      const html = renderToStaticMarkup(<Chewy mood={mood as ChewyMood} />);
      expect(html, mood).toContain(`steps(${frames}, jump-none)`);
      expect(html, mood).toContain(`background-size:${frames * 100}% 100%`);
    }
  });

  it("wears its party clothes at Christmas only", () => {
    expect(renderToStaticMarkup(<Chewy christmas />)).toContain("/chewy/christmas/chewy-idle.png");
    expect(renderToStaticMarkup(<Chewy christmas={false} />)).toContain("url(/chewy/chewy-idle.png)");
  });
});

describe("Chewy's strips", () => {
  // every mood the app can ask for has its strip, one 20 x 20 frame per frame counted in moods.json
  it("match moods.json", () => {
    for (const [mood, { frames }] of Object.entries(MOODS)) {
      const png = readFileSync(join(process.cwd(), "public", "chewy", `chewy-${mood}.png`));
      expect([png.readUInt32BE(16), png.readUInt32BE(20)], mood).toEqual([frames * 20, 20]);
      // the Christmas frames are taller, so a hat fits
      const party = readFileSync(join(process.cwd(), "public", "chewy", "christmas", `chewy-${mood}.png`));
      expect([party.readUInt32BE(16), party.readUInt32BE(20)], mood).toEqual([frames * 20, 26]);
    }
  });
});

describe("what Chewy says on its own", () => {
  const moment: QuipMoment = { now: new Date("2026-12-07T03:00:00Z"), role: "requester", waiting: 0, night: false };
  const every = [
    ...quipsFor(moment), ...quipsFor({ ...moment, night: true }), ...quipsFor({ ...moment, petted: true }),
    ...quipsFor({ ...moment, cheered: true }), ...quipsFor({ ...moment, waiting: 2, role: "custodian" }),
  ];

  it("has many lines, each short, in both languages, with a mood Chewy can do", () => {
    expect(quipsFor(moment).length).toBeGreaterThan(30);
    for (const quip of every) {
      expect(quip.en.trim() && quip.tl.trim(), quip.en).toBeTruthy();
      expect(Math.max(quip.en.length, quip.tl.length), quip.en).toBeLessThanOrEqual(60);
      if (quip.mood) expect(MOODS, quip.en).toHaveProperty(quip.mood);
    }
  });

  it("sleep-talks at night, purrs when petted, and does not repeat itself", () => {
    expect(quipsFor({ ...moment, night: true }).every((quip) => quip.mood === "sleepy" || quip.mood === "yawn")).toBe(true);
    expect(quipsFor({ ...moment, petted: true }).some((quip) => quip.mood === "purr")).toBe(true);
    const said: string[] = [];
    for (let i = 0; i < 10; i++) said.unshift(pickQuip(moment, said).en);
    expect(new Set(said).size).toBe(10);
    expect(quipText(pickQuip(moment, [], () => 0), "tl")).toBe(quipsFor(moment)[0].tl);
  });

  it("talks Christmas until Three Kings, and has something to say about a ride home", () => {
    const party = quipsFor(moment);
    const plain = quipsFor({ ...moment, now: new Date("2027-02-08T03:00:00Z") });
    const says = (lines: typeof party) => lines.map((quip) => quip.en);
    expect(says(party)).toContain("Merry Christmas!");
    // its box is a gift and its butterfly a snowflake then
    expect(says(party)).not.toContain("A butterfly! Hold on…");
    expect(says(plain)).toContain("A butterfly! Hold on…");
    expect(says(plain)).not.toContain("Merry Christmas!");
    const landed = quipsFor({ ...moment, landed: true });
    for (const quip of [...party, ...landed, ...HELD]) {
      expect(quip.tl.trim(), quip.en).toBeTruthy();
      expect(Math.max(quip.en.length, quip.tl.length), quip.en).toBeLessThanOrEqual(60);
    }
    expect(says(quipsFor({ ...moment, landed: true, now: new Date("2027-02-08T03:00:00Z") }))).not.toContain("Merry Christmas! Again!");
  });

  it("knows Friday and payday in Manila", () => {
    // Friday 15 January 2027, 9 am in Manila
    const lines = quipsFor({ ...moment, now: new Date("2027-01-15T01:00:00Z") }).map((quip) => quip.en);
    expect(lines).toEqual(expect.arrayContaining(["It's Friday! ♪", "Payday! ♪", "Good morning!"]));
  });
});
