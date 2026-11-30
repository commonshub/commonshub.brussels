import Link from "next/link";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { eur, signedEur } from "@/app/collectives/format";
import type { ProjectAccounts } from "@/lib/project-accounts";

const amountClass = (n: number) => `text-right tabular-nums ${n < -0.005 ? "text-red-600" : ""}`;

/** The total across accounts, split between the Hub and each project it hosts. */
export function ProjectAccountsSection({ data }: { data: ProjectAccounts }) {
  const { total, projects, hub, gap } = data;
  if (projects.length === 0) return null;
  const sum = hub.balance + projects.reduce((s, p) => s + p.balance, 0);
  const reconciled = Math.abs(sum - total) < 0.01;

  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="text-xl">Balances by project</CardTitle>
        <CardDescription>
          The Commons Hub is fiscal host for other projects; their money sits in the same accounts. A project&apos;s
          balance is everything tagged with it, minus what it spent, since the beginning. The Commons Hub&apos;s share is
          what is left of the total. A negative balance is money the Hub is fronting.
        </CardDescription>
      </CardHeader>
      <CardContent className="overflow-x-auto">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Project</TableHead>
              <TableHead className="text-right">Balance</TableHead>
              <TableHead className="hidden text-right sm:table-cell">Total in</TableHead>
              <TableHead className="hidden text-right sm:table-cell">Total out</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            <TableRow className="group">
              <TableCell className="whitespace-normal font-medium">
                <Link href={`/collectives/${hub.key}`} className="underline-offset-2 group-hover:underline">
                  {hub.label}
                </Link>
                <span className="block text-xs font-normal text-muted-foreground sm:ml-2 sm:inline">host, what is left</span>
              </TableCell>
              <TableCell className={amountClass(hub.balance)}>{eur(hub.balance)}</TableCell>
              <TableCell className="hidden sm:table-cell" />
              <TableCell className="hidden sm:table-cell" />
            </TableRow>
            {projects.map((p) => (
              <TableRow key={p.key} className="group">
                <TableCell className="whitespace-normal font-medium">
                  <Link href={`/collectives/${encodeURIComponent(p.key)}`} className="underline-offset-2 group-hover:underline">
                    {p.label}
                  </Link>
                </TableCell>
                <TableCell className={amountClass(p.balance)}>{eur(p.balance)}</TableCell>
                <TableCell className="hidden text-right tabular-nums text-green-600 sm:table-cell">{eur(p.income)}</TableCell>
                <TableCell className="hidden text-right tabular-nums text-red-600 sm:table-cell">{eur(p.expenses)}</TableCell>
              </TableRow>
            ))}
          </TableBody>
          <TableFooter>
            <TableRow>
              <TableCell className="whitespace-normal">Total across all accounts</TableCell>
              <TableCell className="text-right tabular-nums">
                {eur(total)} {reconciled ? <span title="The rows add up to the total">✓</span> : null}
              </TableCell>
              <TableCell className="hidden sm:table-cell" />
              <TableCell className="hidden sm:table-cell" />
            </TableRow>
          </TableFooter>
        </Table>
        <p className="pt-3 text-xs text-muted-foreground">
          Transactions tagged Commons Hub net to {eur(hub.taggedNet)}
          {Math.abs(gap) >= 0.01 ? (
            <>
              ; the {signedEur(gap)} difference to its share above is money the tags do not explain (opening balances,
              untagged transactions).
            </>
          ) : (
            ", exactly its share above."
          )}{" "}
          Full history per project on <Link href="/collectives" className="underline underline-offset-2">collectives</Link>.
        </p>
      </CardContent>
    </Card>
  );
}
