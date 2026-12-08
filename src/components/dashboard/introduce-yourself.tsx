import { Sparkles } from "lucide-react"

import { hasIntroduced, introductionsUrl } from "@/lib/introductions"

/** Asks a member who hasn't yet to introduce themselves in #introductions (it shows on their profile and on the tablet when they come in). */
export async function IntroduceYourself({ discordId }: { discordId: string }) {
  if ((await hasIntroduced(discordId)) !== false) return null
  return (
    <a href={introductionsUrl()} target="_blank" rel="noopener noreferrer" className="mt-4 flex flex-col items-start gap-3 rounded-2xl border-2 border-dashed border-primary bg-primary/5 p-5 transition hover:bg-primary/10 sm:flex-row sm:items-center">
      <Sparkles className="h-7 w-7 shrink-0 text-primary" />
      <span className="flex-1">
        <span className="block font-bold text-foreground">Introduce yourself</span>
        <span className="block text-sm text-muted-foreground">A few lines in #introductions on Discord: who you are, what you do, what brings you to the hub. It shows on your profile and welcomes you when you come in.</span>
      </span>
      <span className="inline-flex rounded-full bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground">Write it on Discord</span>
    </a>
  )
}
