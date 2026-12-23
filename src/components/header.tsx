"use client";

import Link from "next/link";
import { Logo } from "./logo";
import { Button } from "@/components/ui/button";
import { AuthButton } from "@/components/auth-button";
import { NostrOutboxBadge } from "@/components/nostr-outbox-badge";
import { ArrowLeft, Menu, X, LogOut, Coins } from "lucide-react";
import { useState } from "react";
import { signOut } from "next-auth/react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { avatarUrlOf, useShownUser } from "@/hooks/use-shown-user";
import { useTokenBalance } from "@/hooks/use-token-balance";
import { getDisplayRoles } from "@/lib/roles";
import { SignInDialog } from "@/components/sign-in-dialog";

export function Header() {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [signInOpen, setSignInOpen] = useState(false);
  const { user, viewing } = useShownUser();
  const { balance } = useTokenBalance();

  // Get filtered roles to display
  const displayRoles = getDisplayRoles(user?.roleDetails || []);

  return (
    <header className="fixed top-0 left-0 right-0 z-50 bg-background/80 backdrop-blur-md border-b border-border">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between h-16">
          <Link href="/" className="flex items-center gap-3">
            <Logo className="w-10 h-10" />
            <span className="font-semibold text-lg text-foreground">
              Commons Hub
            </span>
          </Link>

          <nav className="hidden md:flex items-center gap-8">
            <Link
              href="/#events"
              className="text-muted-foreground hover:text-foreground transition-colors"
            >
              Events
            </Link>
            <Link
              href="/coworking"
              className="text-muted-foreground hover:text-foreground transition-colors"
            >
              Coworking
            </Link>
            <Link
              href="/community"
              className="text-muted-foreground hover:text-foreground transition-colors"
            >
              Community
            </Link>
            <Link
              href="https://paragraph.com/@commonshub_bxl?modal=subscribe"
              target="_blank"
              rel="noopener noreferrer"
              className="text-muted-foreground hover:text-foreground transition-colors"
            >
              Newsletter
            </Link>
            <Link
              href="/contact"
              className="text-muted-foreground hover:text-foreground transition-colors"
            >
              Contact
            </Link>
          </nav>

          <div className="hidden md:flex items-center gap-3">
            <Button variant="outline" asChild>
              <Link href="/donate">Donate</Link>
            </Button>
            <Button asChild>
              <Link href="/rooms">Book Space</Link>
            </Button>
            <NostrOutboxBadge />
            <TokenPill balance={balance} />
            <AuthButton />
          </div>

          <div className="md:hidden ml-auto mr-1">
            <TokenPill balance={balance} />
          </div>
          <button
            className="md:hidden p-2"
            onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
            aria-label="Toggle menu"
          >
            {mobileMenuOpen ? (
              <X className="w-6 h-6" />
            ) : (
              <Menu className="w-6 h-6" />
            )}
          </button>
        </div>
      </div>

      {mobileMenuOpen && (
        <div className="md:hidden bg-background border-b border-border">
          <nav className="flex flex-col px-4 py-4 gap-4">
            <Link
              href="/#events"
              className="text-muted-foreground hover:text-foreground transition-colors py-2"
              onClick={() => setMobileMenuOpen(false)}
            >
              Events
            </Link>
            <Link
              href="/coworking"
              className="text-muted-foreground hover:text-foreground transition-colors py-2"
              onClick={() => setMobileMenuOpen(false)}
            >
              Coworking
            </Link>
            <Link
              href="/community"
              className="text-muted-foreground hover:text-foreground transition-colors py-2"
              onClick={() => setMobileMenuOpen(false)}
            >
              Community
            </Link>
            <Link
              href="https://paragraph.com/@commonshub_bxl?modal=subscribe"
              target="_blank"
              rel="noopener noreferrer"
              className="text-muted-foreground hover:text-foreground transition-colors py-2"
              onClick={() => setMobileMenuOpen(false)}
            >
              Newsletter
            </Link>
            <Link
              href="#footer"
              className="text-muted-foreground hover:text-foreground transition-colors py-2"
              onClick={() => setMobileMenuOpen(false)}
            >
              Contact
            </Link>
            <div className="flex flex-col gap-3 pt-4 border-t border-border">
              <Button
                variant="outline"
                asChild
                className="w-full bg-transparent"
              >
                <Link href="/donate">Donate</Link>
              </Button>
              <Button asChild className="w-full">
                <Link href="/rooms">Book Space</Link>
              </Button>

              {/* Auth section for mobile */}
              {user ? (
                <div className="flex flex-col gap-3 pt-2">
                  <Link
                    href={user.discordId ? `/members/${user.username}` : "#"}
                    className="flex items-center gap-3 p-3 rounded-lg bg-muted hover:bg-accent transition-colors"
                    onClick={() => setMobileMenuOpen(false)}
                  >
                    <Avatar className="w-10 h-10">
                      <AvatarImage
                        src={avatarUrlOf(user)}
                      />
                      <AvatarFallback className="bg-primary text-primary-foreground">
                        {user.username?.charAt(0).toUpperCase() || "U"}
                      </AvatarFallback>
                    </Avatar>
                    <div className="flex-1 min-w-0 space-y-1">
                      <p className="font-medium text-sm truncate">
                        {user.username || user.name}
                      </p>
                      {!user.discordId && user.email && (
                        <p className="text-xs text-muted-foreground truncate">{user.email}</p>
                      )}

                      {/* Token balance */}
                      {user.discordId && <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                        <Coins className="w-3.5 h-3.5" />
                        <span>
                          {balance !== null ? `${balance} tokens` : "..."}
                        </span>
                      </div>}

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
                  </Link>
                  {viewing ? (
                    <Button variant="outline" asChild className="w-full">
                      <Link href="/" onClick={() => setMobileMenuOpen(false)}>
                        <ArrowLeft className="w-4 h-4 mr-2" />
                        Back to mine
                      </Link>
                    </Button>
                  ) : (
                    <Button
                      variant="outline"
                      className="w-full"
                      onClick={() => signOut()}
                    >
                      <LogOut className="w-4 h-4 mr-2" />
                      Sign out
                    </Button>
                  )}
                </div>
              ) : (
                <Button
                  variant="outline"
                  className="w-full"
                  onClick={() => (setMobileMenuOpen(false), setSignInOpen(true))}
                >
                  Sign in
                </Button>
              )}
            </div>
          </nav>
        </div>
      )}
      <SignInDialog open={signInOpen} onOpenChange={setSignInOpen} />
    </header>
  );
}

/** The signed-in member's tokens, in the top bar. */
function TokenPill({ balance }: { balance: number | null }) {
  if (balance === null) return null;
  return (
    <Link
      href="/economy"
      className="inline-flex items-center gap-1.5 rounded-full bg-primary/10 px-3 py-1 text-sm font-semibold text-primary hover:bg-primary/15"
      title="Your tokens"
    >
      <Coins className="w-4 h-4" />
      {Math.floor(balance).toLocaleString("en-GB")}
      <span className="sr-only sm:not-sr-only font-normal">tokens</span>
    </Link>
  );
}
