import { useState, useEffect } from "react";
import { useShownUser } from "@/hooks/use-shown-user";

const CACHE_DURATION = 60 * 1000; // 1 minute

interface CacheEntry {
  balance: number;
  timestamp: number;
}

// In-memory cache shared across all hook instances
const balanceCache = new Map<string, CacheEntry>();

/**
 * The member's token balance, in whole tokens (rounded), for the header: theirs, or that of who
 * an admin is looking at.
 * Asks only for the balance (read from the chain), cached for a minute.
 * When it can't be read, null: the header hides it rather than showing 0.
 */
export function useTokenBalance() {
  const discordId = useShownUser().user?.discordId;
  const [balance, setBalance] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!discordId) {
      setBalance(null);
      setLoading(false);
      return;
    }

    const cacheKey = `balance:${discordId}`;
    const cached = balanceCache.get(cacheKey);
    const now = Date.now();

    // Return cached value if still fresh
    if (cached && now - cached.timestamp < CACHE_DURATION) {
      setBalance(cached.balance);
      setLoading(false);
      return;
    }

    // Someone else now: never the previous person's balance, not even for a moment.
    let current = true;
    setBalance(cached ? cached.balance : null);
    // Fetch fresh data
    const fetchBalance = async () => {
      try {
        const res = await fetch(`/api/member/${discordId}/tokens?balance=1`);
        if (!res.ok) {
          throw new Error("Failed to fetch token balance");
        }

        const data = await res.json();
        const newBalance = Math.round(Number(data.balance) || 0);

        // Update cache
        balanceCache.set(cacheKey, {
          balance: newBalance,
          timestamp: Date.now(),
        });

        if (!current) return;
        setBalance(newBalance);
        setLoading(false);
      } catch (error) {
        console.error("[useTokenBalance] Error fetching balance:", error);
        if (!current) return;
        // On error, use cached value if available
        setBalance(cached ? cached.balance : null);
        setLoading(false);
      }
    };

    fetchBalance();
    return () => {
      current = false;
    };
  }, [discordId]);

  return { balance, loading };
}
