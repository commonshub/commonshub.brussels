import * as fs from "fs";
import * as path from "path";
import { MEMBER_UPDATES, dashboardUpdate, mayReadMemberUpdates, memberUpdateMarkdown, parseUpdatesCookie } from "@/lib/member-updates";
import { isMember } from "@/lib/admin-check";
import { isMemberEmail } from "@/lib/member-activation";
import { membershipStanding } from "@/lib/membership-standing";

jest.mock("@/auth", () => ({ auth: jest.fn() }));
jest.mock("@/lib/admin-check", () => ({ isMember: jest.fn() }));
jest.mock("@/lib/membership-standing", () => ({ membershipStanding: jest.fn() }));
jest.mock("@/lib/member-activation", () => ({ isMemberEmail: jest.fn() }));

describe("updates to members", () => {
  it("has a text for every update, and none of it under public/", () => {
    for (const u of MEMBER_UPDATES) {
      expect(u.slug).toMatch(/^\d{6}$/);
      expect(memberUpdateMarkdown(u.slug)?.length).toBeGreaterThan(500);
    }
    expect(fs.existsSync(path.join(__dirname, "..", "public", "members"))).toBe(false);
    expect(memberUpdateMarkdown("../secrets")).toBeNull();
  });

  it("reads the cookie, ignoring anything else in it", () => {
    expect(parseUpdatesCookie(undefined)).toEqual({});
    expect(parseUpdatesCookie("not json")).toEqual({});
    expect(parseUpdatesCookie(encodeURIComponent(JSON.stringify({ "202612": "read", x: "dismissed", "202611": "?" })))).toEqual({ "202612": "read" });
  });

  it("shows the latest update on the dashboard, bold until read, gone once dismissed", () => {
    const latest = MEMBER_UPDATES[0].slug;
    expect(dashboardUpdate({})).toMatchObject({ update: { slug: latest }, unread: true });
    expect(dashboardUpdate({ [latest]: "read" })).toMatchObject({ unread: false });
    expect(dashboardUpdate({ [latest]: "dismissed" })).toBeNull();
  });

  it("is for members and the contacts of member organisations only", async () => {
    (isMember as jest.Mock).mockResolvedValue(false);
    (isMemberEmail as jest.Mock).mockReturnValue(false);
    (membershipStanding as jest.Mock).mockResolvedValue({ state: "none" });
    expect(await mayReadMemberUpdates(null)).toBe(false);
    expect(await mayReadMemberUpdates({ email: "someone@example.org" })).toBe(false);
    expect(await mayReadMemberUpdates({ discordId: "1" })).toBe(false);

    (isMember as jest.Mock).mockResolvedValue(true);
    expect(await mayReadMemberUpdates({ discordId: "1" })).toBe(true);
    // The member role only counts for a Discord session.
    expect(await mayReadMemberUpdates({ email: "someone@example.org" })).toBe(false);

    (isMember as jest.Mock).mockResolvedValue(false);
    (isMemberEmail as jest.Mock).mockReturnValue(true);
    expect(await mayReadMemberUpdates({ email: "contact@member-org.example" })).toBe(true);

    (isMemberEmail as jest.Mock).mockReturnValue(false);
    (membershipStanding as jest.Mock).mockResolvedValue({ state: "member" });
    expect(await mayReadMemberUpdates({ email: "just-paid@example.org" })).toBe(true);
  });
});
