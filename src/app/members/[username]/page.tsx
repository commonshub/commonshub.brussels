import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Calendar, ArrowLeft, Heart, Coins, MessageCircle } from "lucide-react";
import Link from "next/link";
import settings from "@/settings/settings.json";
import MemberNotFound from "./not-found";
import { resolveMessagesImages } from "@/lib/discord-image-resolver";
import { MemberBalance } from "@/components/member-balance";
import { MemberProfileContent } from "@/components/member-profile-content";
import fs from "fs";
import path from "path";
import { auth } from "@/auth";
import { isMember } from "@/lib/admin-check";
import { lookupMember } from "@/lib/day-data";
import { discordProfileUrl } from "@/lib/door-today";
import { findMemberByUsername } from "@/lib/view-as";
import { tierDir } from "@/lib/data-paths";
import { SignInPrompt } from "@/components/day/sign-in-prompt";
import { listPages } from "@/lib/member-pages";

interface Contributor {
  id: string;
  username: string;
  displayName: string;
  avatar: string | null;
  contributionCount: number;
  joinedAt: string | null;
}

interface Contribution {
  content: string;
  timestamp: string;
  mentions: string[];
  attachments?: Array<{
    id: string;
    url: string;
    proxyUrl: string;
    contentType?: string;
  }>;
  author?: {
    id: string;
    username: string;
    displayName: string;
    avatar: string | null;
  };
  messageId: string;
  channelId?: string;
  reactions?: Array<{ emoji: string; count: number; me?: boolean }>;
}

interface Introduction {
  content: string;
  timestamp: string;
  attachments?: Array<{
    id: string;
    url: string;
    proxyUrl: string;
    contentType?: string;
  }>;
}

interface DiscordData {
  contributors: Contributor[];
  introductions: Record<string, Introduction[]>;
  contributions: Record<string, Contribution[]>;
  contributionsTotalCount?: Record<string, number>;
  userMap: Record<string, string>;
  channelMap: Record<string, string>;
}

const guildId = settings.discord.guildId;

interface PublicContributor {
  id: string;
  profile?: { username?: string; name?: string; avatar_url?: string | null };
  username?: string;
  displayName?: string | null;
  avatar?: string | null;
  joinedAt?: string | null;
  contributionCount?: number;
}

function readPublicContributors(): PublicContributor[] {
  try {
    const file = path.join(tierDir("public"), "contributors.json");
    if (!fs.existsSync(file)) return [];
    const data = JSON.parse(fs.readFileSync(file, "utf-8")) as { contributors?: PublicContributor[] };
    return data.contributors ?? [];
  } catch (error) {
    console.error("Failed to read contributors:", error);
    return [];
  }
}

function toContributor(c: PublicContributor): Contributor {
  const username = c.profile?.username ?? c.username ?? c.id;
  return {
    id: c.id,
    username,
    displayName: c.profile?.name ?? c.displayName ?? username,
    avatar: c.profile?.avatar_url ?? c.avatar ?? null,
    contributionCount: c.contributionCount ?? 0,
    joinedAt: c.joinedAt ?? null,
  };
}

/** What anyone may see: the contributor as listed in the public tier. */
function getPublicMember(username: string): Contributor | null {
  const found = readPublicContributors().find((c) => (c.profile?.username ?? c.username) === username);
  return found ? toContributor(found) : null;
}

/**
 * The full profile, which chb writes only into the members tier
 * (latest/members/profiles/<username>.json): introductions, contributions,
 * photos. Read for member sessions only.
 */
function getMemberData(username: string): {
  member: Contributor;
  introductions: Introduction[];
  contributions: Contribution[];
  totalContributions: number;
  imagesByMonth: Record<string, any[]>;
  userMap: Record<string, string>;
  channelMap: Record<string, string>;
} | null {
  if (!/^[\w.-]+$/.test(username)) return null;
  try {
    const profilePath = path.join(tierDir("members"), "profiles", `${username}.json`);
    if (!fs.existsSync(profilePath)) return null;
    const profile = JSON.parse(fs.readFileSync(profilePath, "utf-8"));

    const userMap: Record<string, any> = Object.fromEntries(
      readPublicContributors().map((c) => {
        const contributor = toContributor(c);
        return [c.id, { username: contributor.username, displayName: contributor.displayName }];
      })
    );

    const member: Contributor = {
      id: profile.id,
      username: profile.username,
      displayName: profile.displayName,
      avatar: profile.avatar,
      contributionCount: profile.contributionCount,
      joinedAt: profile.joinedAt,
    };

    return {
      member,
      introductions: profile.introductions || [],
      contributions: profile.contributions || [],
      totalContributions: profile.contributions?.length || 0,
      imagesByMonth: profile.imagesByMonth || {},
      userMap,
      channelMap: {},
    };
  } catch (error) {
    console.error("Failed to read member data:", error);
    return null;
  }
}

interface MemberPageProps {
  params: Promise<{ username: string }>;
}

// Force dynamic rendering - required because root layout uses auth() which reads cookies
export const dynamic = 'force-dynamic';


export default async function MemberProfilePage({ params }: MemberPageProps) {
  const { username } = await params;
  const viewerIsMember = await isMember();
  // Signed in with Discord (not themselves): a button to message them there.
  const viewer = (await auth())?.user;
  const viewerDiscordId = viewer?.discordId;
  const data = viewerIsMember ? getMemberData(username) : null;
  // A member with no profile yet (chb writes one with their first contribution), by Discord id or
  // username: for members only, from Discord. Your own never depends on it: the menu links to it.
  const isMe = !!viewerDiscordId && viewer?.username?.toLowerCase() === username.toLowerCase();
  const own = isMe ? { id: viewerDiscordId!, username: viewer!.username!, name: viewer!.name || viewer!.username!, avatar: viewer!.avatar ? `https://cdn.discordapp.com/avatars/${viewerDiscordId}/${viewer!.avatar}.png?size=256` : undefined } : null;
  const discordId = data || !viewerIsMember ? null : /^\d{5,25}$/.test(username) ? username : isMe ? viewerDiscordId! : ((await findMemberByUsername(username).catch(() => null))?.discordId ?? null);
  const byId = (discordId ? await lookupMember(discordId) : null) ?? own;
  const publicMember = data?.member ?? getPublicMember(username) ?? (byId ? { id: byId.id, username: byId.username ?? byId.id, displayName: byId.name, avatar: byId.avatar ?? null, contributionCount: 0, joinedAt: null } : null);

  if (!publicMember) {
    return <MemberNotFound />;
  }

  const member = publicMember;
  const { introductions = [], contributions = [], totalContributions = 0, imagesByMonth = {}, userMap = {}, channelMap = {} } = data ?? {};

  // The pages they published (lib/member-pages.ts): members see them all, others the public ones.
  const pages = listPages(member.username.toLowerCase()).filter((p) => viewerIsMember || p.visibility === "public");

  // Resolve local image paths for all messages
  const resolvedIntroductions = resolveMessagesImages(introductions);
  const resolvedContributions = resolveMessagesImages(contributions);

  return (
    <main className="min-h-screen bg-background">
      <div className="max-w-2xl mx-auto px-4 py-12">
        <Link
          href="/community"
          className="inline-flex items-center gap-2 text-muted-foreground hover:text-foreground mb-8 transition-colors"
        >
          <ArrowLeft className="w-4 h-4" />
          Back to Community
        </Link>

        <div className="bg-card border border-border rounded-2xl p-8">
          <div className="flex flex-col items-center text-center mb-8">
            <Avatar className="w-32 h-32 mb-4 ring-4 ring-primary/20">
              <AvatarImage
                src={member.avatar || undefined}
                alt={member.displayName}
              />
              <AvatarFallback className="bg-primary text-primary-foreground text-4xl">
                {member.displayName.charAt(0).toUpperCase()}
              </AvatarFallback>
            </Avatar>

            <h1 className="text-2xl font-bold text-foreground mb-1">
              {member.displayName}
            </h1>
            <p className="text-muted-foreground">@{member.username}</p>

            {member.joinedAt && (
              <div className="flex items-center gap-2 mt-4 text-sm text-muted-foreground">
                <Calendar className="w-4 h-4" />
                <span>
                  Member since{" "}
                  {new Date(member.joinedAt).toLocaleDateString("en-GB", {
                    day: "numeric",
                    month: "long",
                    year: "numeric",
                  })}
                </span>
              </div>
            )}

            {viewerDiscordId && viewerDiscordId !== member.id && /^\d{5,25}$/.test(member.id) && (
              <Button asChild className="mt-5 gap-2 rounded-full">
                <a href={discordProfileUrl(member.id)} target="_blank" rel="noopener noreferrer">
                  <MessageCircle className="h-4 w-4" />
                  Send {member.displayName.split(" ")[0]} a message
                </a>
              </Button>
            )}

            <MemberBalance userId={member.id} />
          </div>

          {pages.length > 0 && (
            <div className="mb-8">
              <h2 className="text-lg font-semibold text-foreground mb-2">Pages</h2>
              <ul className="divide-y divide-border rounded-lg border border-border">
                {pages.map((p) => (
                  <li key={p.slug}>
                    <Link href={`/members/${p.username}/${p.slug}`} className="block px-4 py-3 hover:bg-muted/40">
                      <div className="font-medium text-foreground">{p.title}</div>
                      {p.description && <div className="text-sm text-muted-foreground line-clamp-2">{p.description}</div>}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {data ? (
            <MemberProfileContent
              member={member}
              resolvedIntroductions={resolvedIntroductions}
              resolvedContributions={resolvedContributions}
              totalContributions={totalContributions}
              imagesByMonth={imagesByMonth}
              userMap={userMap}
              channelMap={channelMap}
              guildId={guildId}
            />
          ) : viewerIsMember ? (
            <p className="text-center text-sm text-muted-foreground">No detailed profile yet for {member.displayName}.</p>
          ) : (
            <SignInPrompt>Members can see {member.displayName}&apos;s introduction, contributions and photos.</SignInPrompt>
          )}

          {!viewerDiscordId && (
          <div className="mt-8 flex justify-center">
            <Button asChild variant="outline">
              <a
                href={settings.socials.discord}
                target="_blank"
                rel="noopener noreferrer"
              >
                Say Hi on Discord
              </a>
            </Button>
          </div>
          )}
        </div>
      </div>
    </main>
  );
}
