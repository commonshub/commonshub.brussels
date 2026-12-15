import type { Metadata } from "next"
import { notFound } from "next/navigation"
import Link from "next/link"
import { Lock } from "lucide-react"

import { MarkdownDocument } from "@/components/markdown-document"
import { MarkRead } from "@/components/member-updates/mark-read"
import { SignInInline } from "@/components/sign-in-dialog"
import { findMemberUpdate, memberUpdateMarkdown, memberUpdatesReader } from "@/lib/member-updates"

// Who may read it depends on the session.
export const dynamic = "force-dynamic"

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const update = findMemberUpdate((await params).slug)
  // The title only: the text is for members.
  return { title: update ? `${update.title} | Members | Commons Hub Brussels` : "Update to members | Commons Hub Brussels", robots: { index: false, follow: false } }
}

const longDate = (iso: string) => new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "Europe/Brussels" })

/**
 * /members/updates/<YYYYMM>: an update to members (lib/member-updates.ts),
 * for members and the contacts of member organisations only. Anyone else
 * sees that it exists, not what it says.
 */
export default async function MemberUpdatePage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params
  const update = findMemberUpdate(slug)
  const markdown = update ? memberUpdateMarkdown(slug) : null
  if (!update || !markdown) notFound()
  const { signedIn, allowed } = await memberUpdatesReader()

  return (
    <div className="mx-auto max-w-2xl px-4 pb-20 pt-28">
      <p className="text-sm font-semibold uppercase tracking-wider text-primary">Update to members · {longDate(update.date)}</p>
      <h1 className="mt-2 text-3xl font-extrabold leading-tight text-foreground sm:text-4xl">{update.title}</h1>
      {allowed ? (
        <>
          <MarkRead slug={slug} />
          <div className="mt-8 [&_img]:my-2 [&_img]:h-auto [&_img]:w-full [&_img]:rounded-xl [&_img[src*='open-belfry']]:mx-auto [&_img[src*='open-belfry']]:max-w-xs">
            <MarkdownDocument markdown={markdown} />
          </div>
          <p className="mt-12 border-t border-border pt-6 text-sm text-muted-foreground">
            <Link href="/" className="text-primary underline underline-offset-2">
              Back to your dashboard
            </Link>
          </p>
        </>
      ) : (
        <div className="mt-8 rounded-2xl border border-border bg-card p-6">
          <p className="flex items-center gap-2 font-semibold text-foreground">
            <Lock className="h-4 w-4" aria-hidden />
            For members only
          </p>
          {signedIn ? (
            <p className="mt-2 text-muted-foreground">
              This update is for members of the Commons Hub and the contacts of member organisations. If you are one, sign in with the address you pay your membership with, or{" "}
              <Link href="/membership" className="text-primary underline underline-offset-2">
                become a member
              </Link>
              .
            </p>
          ) : (
            <>
              <p className="mt-2 text-muted-foreground">Sign in to read it: with the email address of your membership or of your organisation, or with Discord.</p>
              <div className="mt-5 max-w-sm">
                <SignInInline />
              </div>
            </>
          )}
        </div>
      )}
    </div>
  )
}
