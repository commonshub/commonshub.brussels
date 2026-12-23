"use client"

import { useState } from "react"
import { signOut } from "next-auth/react"
import { SignInDialog } from "@/components/sign-in-dialog"
import { Button } from "@/components/ui/button"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { ArrowLeft, LogOut, User, Coins } from "lucide-react"
import { avatarUrlOf, useShownUser } from "@/hooks/use-shown-user"
import { useTokenBalance } from "@/hooks/use-token-balance"
import { getDisplayRoles } from "@/lib/roles"
import Link from "next/link"

export function AuthButton() {
  const { user, viewing, status } = useShownUser()
  const [signInOpen, setSignInOpen] = useState(false)
  const { balance } = useTokenBalance()

  if (status === "loading") {
    return (
      <Button variant="ghost" size="icon" disabled>
        <User className="w-5 h-5" />
      </Button>
    )
  }

  if (user) {
    const avatarUrl = avatarUrlOf(user)

    const displayRoles = getDisplayRoles(user.roleDetails || [])

    return (
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="icon" className={`rounded-full ${viewing ? "ring-2 ring-amber-400" : ""}`} aria-label={viewing ? `Viewing as ${user.username || user.name || user.email}` : "Your account"}>
            <Avatar className="w-8 h-8">
              <AvatarImage src={avatarUrl} />
              <AvatarFallback className="bg-primary text-primary-foreground text-sm">
                {user.username?.charAt(0).toUpperCase() || "U"}
              </AvatarFallback>
            </Avatar>
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="min-w-[200px]">
          <DropdownMenuLabel>
            <div className="space-y-2">
              <p className="font-medium">{user.username || user.name}</p>
              {!user.discordId && user.email && <p className="text-xs font-normal text-muted-foreground">{user.email}</p>}
              {user.testMode && <p className="inline-block rounded bg-amber-200 px-1.5 py-0.5 text-xs font-semibold text-amber-950">Test mode</p>}

              {/* Token balance */}
              {user.discordId && (
                <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                  <Coins className="w-3.5 h-3.5" />
                  <span>{balance !== null ? `${balance} tokens` : "Loading..."}</span>
                </div>
              )}

              {/* Roles */}
              {displayRoles.length > 0 && (
                <div className="flex flex-wrap gap-1">
                  {displayRoles.map((role) => (
                    <span
                      key={role.id}
                      className="text-xs px-1.5 py-0.5 rounded bg-primary/10 text-primary"
                    >
                      {role.name}
                    </span>
                  ))}
                </div>
              )}
            </div>
          </DropdownMenuLabel>
          <DropdownMenuSeparator />
          {user.discordId && (
            <DropdownMenuItem asChild className="cursor-pointer">
              <Link href={`/members/${user.username}`}>
                <User className="w-4 h-4 mr-2" />
                Profile
              </Link>
            </DropdownMenuItem>
          )}
          {viewing ? (
            <DropdownMenuItem asChild className="cursor-pointer">
              <Link href="/">
                <ArrowLeft className="w-4 h-4 mr-2" />
                Back to mine
              </Link>
            </DropdownMenuItem>
          ) : (
            <DropdownMenuItem onClick={() => signOut()} className="cursor-pointer">
              <LogOut className="w-4 h-4 mr-2" />
              Sign out
            </DropdownMenuItem>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
    )
  }

  return (
    <>
      <Button variant="ghost" size="icon" aria-label="Sign in" onClick={() => setSignInOpen(true)}>
        <User className="w-5 h-5" />
      </Button>
      <SignInDialog open={signInOpen} onOpenChange={setSignInOpen} />
    </>
  )
}
