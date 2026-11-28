import Image from "next/image"
import Link from "next/link"
import { CreditCard, HeartHandshake } from "lucide-react"

import { BankTransferDetails } from "@/components/bank-transfer-details"
import { Button } from "@/components/ui/button"

const STRIPE_DONATION_URL = "https://buy.stripe.com/7sIdSnbxz7AE1bi28m"
const GIVETH_PROJECT_URL = "https://www.giveth.io/project/commons-hub-brussels"

export function DonateSection() {
  return (
    <main className="min-h-screen">
      <section className="pt-32 pb-16 bg-primary/5">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="max-w-3xl">
            <h1 className="text-4xl sm:text-5xl font-bold text-foreground">
              Support Commons Hub Brussels
            </h1>
            <p className="mt-6 text-xl text-muted-foreground">
              Help us keep the Commons Hub open. Contribute to our costs.
            </p>
            <p className="mt-4 text-muted-foreground">
              Rather cover something specific, like a month of rent or the internet?{" "}
              <Link href="/contribute" className="underline hover:text-foreground">
                See all the ways to contribute
              </Link>
              .
            </p>
          </div>
        </div>
      </section>

      <section className="py-16 bg-background">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col gap-6">
          <div className="grid md:grid-cols-2 md:items-start gap-6">
            <div className="bg-card p-8 rounded-lg border border-border flex flex-col items-center text-center">
              <h2 className="text-2xl font-bold text-foreground mb-3">
                Card or Bancontact
              </h2>
              <p className="text-muted-foreground mb-6">
                Donate online via Stripe with a credit card or Bancontact.
              </p>
              <Button asChild size="lg">
                <a
                  href={STRIPE_DONATION_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  <CreditCard className="w-5 h-5" />
                  Donate online
                </a>
              </Button>
            </div>

            <div className="bg-card p-8 rounded-lg border border-border flex flex-col items-center text-center">
              <h2 className="text-2xl font-bold text-foreground mb-3">
                Bank transfer
              </h2>
              <p className="text-muted-foreground mb-6">
                <span className="hidden md:inline">
                  Scan the QR code with your banking app to donate via SEPA
                  transfer.
                </span>
                <span className="md:hidden">
                  Copy the details below into your banking app, or save the QR
                  code image and import it from your banking app&apos;s scanner.
                </span>
              </p>
              {/*
                EPC069-12 SEPA transfer QR, generated from src/lib/bank-details.ts
                with: bun run generate:donate-qrcode
              */}
              <Image
                src="/images/donate-qrcode.png"
                alt="QR code for donating via bank transfer"
                width={240}
                height={240}
                className="rounded-md mb-6"
              />
              <BankTransferDetails />
            </div>
          </div>

          <div className="bg-card p-8 rounded-lg border border-border flex flex-col items-center text-center">
            <h2 className="text-2xl font-bold text-foreground mb-3">Giveth</h2>
            <p className="text-muted-foreground mb-6 max-w-2xl">
              Commons Hub Brussels is a community-governed space in the heart of
              Brussels. We&apos;re on Giveth because we believe funding the
              commons should be as transparent as the commons themselves.
              Support our work and help us keep the doors open for everyone.
            </p>
            <Button asChild size="lg">
              <a
                href={GIVETH_PROJECT_URL}
                target="_blank"
                rel="noopener noreferrer"
              >
                <HeartHandshake className="w-5 h-5" />
                Donate on Giveth
              </a>
            </Button>
          </div>
        </div>
      </section>
    </main>
  )
}
