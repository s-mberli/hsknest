"use client";

import { signIn } from "next-auth/react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { trackEvent, type UpgradeSource } from "@/lib/analytics";
import { X } from "lucide-react";

interface UpgradeModalProps {
  isOpen: boolean;
  onClose: () => void;
  title?: string;
  description?: string;
  canClose?: boolean;
  /** Which prompt this is, reported with `guest_upgrade_complete`. */
  source: UpgradeSource;
  /** Optional way past the form, e.g. "Not now, keep studying". */
  secondaryAction?: { label: string; onClick: () => void };
  /** Runs after a successful upgrade instead of refreshing the current page. */
  onUpgraded?: () => void;
}

export function UpgradeModal({
  isOpen,
  onClose,
  title = "Save your progress",
  description = "Create a free account to keep your progress and continue on any device.",
  canClose = true,
  source,
  secondaryAction,
  onUpgraded,
}: UpgradeModalProps) {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);

  if (!isOpen) return null;

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    try {
      const res = await fetch("/api/account/upgrade", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        toast.error(
          data.error ?? "Could not save the account.",
          // 409: the email belongs to an existing account. Signing in there
          // does not merge this guest's progress (no merge exists yet), so
          // the server message says so and the action is labelled honestly.
          res.status === 409
            ? {
                duration: 10_000,
                action: {
                  label: "Sign in anyway",
                  onClick: () => router.push("/login"),
                },
              }
            : undefined
        );
        return;
      }
      // Email changed, so the JWT session must be re-issued.
      const login = await signIn("credentials", {
        email,
        password,
        redirect: false,
      });
      if (login?.error) {
        toast.error("Account saved — please sign in with your new email.");
        router.push("/login");
        return;
      }
      toast.success("Account saved — your progress is yours now.");
      trackEvent("guest_upgrade_complete", { source });
      onClose();
      if (onUpgraded) onUpgraded();
      else router.refresh();
    } catch {
      toast.error("Could not reach the server. Your account was not saved yet, please try again.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-background/80 backdrop-blur-sm px-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="upgrade-modal-title"
        className="relative w-full max-w-md rounded-2xl border bg-card p-6 shadow-xl"
      >
        {canClose && (
          <button
            onClick={onClose}
            className="absolute right-4 top-4 rounded-sm opacity-70 ring-offset-background transition-opacity hover:opacity-100 focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2"
          >
            <X className="size-4" />
            <span className="sr-only">Close</span>
          </button>
        )}
        <div className="mb-6 space-y-2 text-center">
          <h2 id="upgrade-modal-title" className="text-xl font-bold">{title}</h2>
          <p className="text-sm text-muted-foreground">{description}</p>
        </div>
        <form onSubmit={onSubmit} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="upgrade-email-modal">Email</Label>
            <Input
              id="upgrade-email-modal"
              type="email"
              autoComplete="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="upgrade-password-modal">Password</Label>
            <Input
              id="upgrade-password-modal"
              type="password"
              autoComplete="new-password"
              required
              minLength={8}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </div>
          <div className="pt-2">
            <Button type="submit" className="w-full" disabled={loading}>
              {loading ? "Saving…" : "Create my account"}
            </Button>
            {secondaryAction && (
              <Button
                type="button"
                variant="ghost"
                className="mt-2 w-full"
                disabled={loading}
                onClick={secondaryAction.onClick}
              >
                {secondaryAction.label}
              </Button>
            )}
          </div>
          <p className="text-center text-xs text-muted-foreground">
            At least 8 characters. Your words, lists, and review history stay exactly as they are.
          </p>
        </form>
      </div>
    </div>
  );
}
