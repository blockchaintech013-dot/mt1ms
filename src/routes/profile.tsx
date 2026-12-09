
import { useEffect, useState } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import {
  ArrowLeft,
  UserRound,
  Phone,
  Mail,
  ShieldCheck,
  Gift,
  Copy,
  Check,
  Users,
  CalendarDays,
  Save,
  Loader2,
} from "lucide-react";
import { motion } from "motion/react";
import { supabase } from "@/lib/supabase";
import type { User as SupabaseUser } from "@supabase/supabase-js";

export const Route = createFileRoute("/profile")({
  component: ProfilePage,
});

type Profile = {
  id: string;
  username: string | null;
  phone_number: string | null;
  email: string | null;
  referral_code: string | null;
};

type Referral = {
  id: string;
  referred_user_id: string;
  referral_code: string;
  created_at: string;
};

function ProfilePage() {
  const navigate = useNavigate();

  const [user, setUser] = useState<SupabaseUser | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);

  const [username, setUsername] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");

  const [referrals, setReferrals] = useState<Referral[]>([]);
  const [totalReferrals, setTotalReferrals] = useState(0);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [copied, setCopied] = useState(false);

  const [message, setMessage] = useState("");
  const [errorMessage, setErrorMessage] = useState("");

  // Return to game.
  const goToGame = () => {
    navigate({ to: "/game" });
  };

  // Load profile and referrals.
  useEffect(() => {
    let mounted = true;

    const loadProfile = async () => {
      const {
        data: { user: currentUser },
        error: authError,
      } = await supabase.auth.getUser();

      if (!mounted) return;

      if (authError || !currentUser) {
        navigate({ to: "/" });
        return;
      }

      setUser(currentUser);

      const { data, error } = await supabase
        .from("profiles")
        .select("id, username, phone_number, email, referral_code")
        .eq("id", currentUser.id)
        .single();

      if (!mounted) return;

      if (error) {
        console.error("Profile loading error:", error.message);
        setErrorMessage("Could not load your profile. Please try again.");
        setLoading(false);
        return;
      }

      const profileData = data as Profile;

      setProfile(profileData);
      setUsername(profileData.username || "");
      setPhone(profileData.phone_number || "");
      setEmail(profileData.email || "");

      // Fetch the five most recent referrals and the actual total count.
      const { data: referralData, error: referralError, count } =
        await supabase
          .from("referrals")
          .select(
            "id, referred_user_id, referral_code, created_at",
            { count: "exact" }
          )
          .eq("referrer_id", currentUser.id)
          .order("created_at", { ascending: false })
          .limit(5);

      if (!mounted) return;

      if (referralError) {
        console.error("Referral loading error:", referralError.message);
      } else {
        setReferrals((referralData || []) as Referral[]);
        setTotalReferrals(count ?? 0);
      }

      setLoading(false);
    };

    loadProfile();

    return () => {
      mounted = false;
    };
  }, [navigate]);

  // Save username and phone number only.
  const handleSave = async () => {
    if (!user || !profile) return;

    setSaving(true);
    setMessage("");
    setErrorMessage("");

    const cleanUsername = username.trim();
    const cleanPhone = phone.trim();

    if (!cleanUsername || !cleanPhone) {
      setErrorMessage("Please enter both your username and phone number.");
      setSaving(false);
      return;
    }

    try {
      // Update only the user's own public profile.
      // No Supabase Auth email or phone update is performed.
      const { data, error } = await supabase
        .from("profiles")
        .update({
          username: cleanUsername,
          phone_number: cleanPhone,
          updated_at: new Date().toISOString(),
        })
        .eq("id", user.id)
        .select("id, username, phone_number, email, referral_code")
        .single();

      if (error) throw error;

      setProfile(data as Profile);
      setUsername(data.username || "");
      setPhone(data.phone_number || "");
      setEmail(data.email || "");

      setMessage("Your username and phone number have been saved successfully.");
    } catch (error) {
      console.error("Profile update error:", error);
      setErrorMessage(
        error instanceof Error
          ? error.message
          : "Could not update your profile."
      );
    } finally {
      setSaving(false);
    }
  };

  // Generate a unique referral code only once.
  const generateReferralCode = async () => {
    if (!user || !profile || profile.referral_code) return;

    setGenerating(true);
    setMessage("");
    setErrorMessage("");

    const characters = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

    const makeCode = () => {
      const randomValues = crypto.getRandomValues(
        new Uint8Array(8)
      );

      const suffix = Array.from(randomValues)
        .map((value) => characters[value % characters.length])
        .join("");

      return `SHB${suffix}`;
    };

    try {
      // Try a few times in the extremely unlikely event of a collision.
      for (let attempt = 0; attempt < 5; attempt++) {
        const code = makeCode();

        const { data, error } = await supabase
          .from("profiles")
          .update({ referral_code: code })
          .eq("id", user.id)
          .is("referral_code", null)
          .select("referral_code")
          .maybeSingle();

        if (error) throw error;

        if (data?.referral_code) {
          setProfile((previous) =>
            previous
              ? { ...previous, referral_code: data.referral_code }
              : previous
          );

          setMessage("Your referral code has been generated!");
          return;
        }

        // Another request may have generated it already.
        const { data: existing, error: fetchError } = await supabase
          .from("profiles")
          .select("referral_code")
          .eq("id", user.id)
          .single();

        if (fetchError) throw fetchError;

        if (existing?.referral_code) {
          setProfile((previous) =>
            previous
              ? { ...previous, referral_code: existing.referral_code }
              : previous
          );
          return;
        }
      }

      throw new Error("Could not generate a referral code. Try again.");
    } catch (error) {
      console.error("Referral code error:", error);
      setErrorMessage(
        error instanceof Error
          ? error.message
          : "Could not generate your referral code."
      );
    } finally {
      setGenerating(false);
    }
  };

  // Copy referral code.
  const copyReferralCode = async () => {
    if (!profile?.referral_code) return;

    try {
      await navigator.clipboard.writeText(profile.referral_code);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setErrorMessage("Could not copy referral code.");
    }
  };

  // Share referral code.
  const shareReferralCode = async () => {
    if (!profile?.referral_code) return;

    const referralLink =
      `${window.location.origin}/?ref=${profile.referral_code}`;

    const shareText =
      `Join me on SHABIKIA BET! Use my referral code to get 50% bonus on deposits above 300 upto 500,Bonus only applies to new users depositing for the first time: ${profile.referral_code}\n${referralLink}`;

    if (navigator.share) {
      try {
        await navigator.share({
          title: "Join SHABIKIA BET",
          text: shareText,
          url: referralLink,
        });
      } catch (error) {
        if (error instanceof Error && error.name !== "AbortError") {
          setErrorMessage("Could not share your referral link.");
        }
      }
    } else {
      await navigator.clipboard.writeText(shareText);
      setMessage("Referral link copied!");
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen grid place-items-center bg-background">
        <Loader2 className="size-8 animate-spin text-primary" />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background text-foreground">

      {/* Header */}
      <header className="sticky top-0 z-40 border-b border-border/70 bg-background/90 backdrop-blur-xl">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-4">

          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={goToGame}
              className="grid size-10 place-items-center rounded-xl border border-border bg-card transition-colors hover:bg-secondary"
              aria-label="Back to game"
            >
              <ArrowLeft className="size-5" />
            </button>

            <div>
              <h1 className="font-display text-lg font-bold">
                My Account
              </h1>
              <p className="text-xs text-muted-foreground">
                Manage your account and referrals
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={goToGame}
            className="rounded-xl bg-primary px-4 py-2 text-sm font-bold text-primary-foreground transition-opacity hover:opacity-90"
          >
            Back to Game
          </button>
        </div>
      </header>

      <main className="mx-auto max-w-6xl space-y-6 px-4 py-8">

        {/* Page introduction */}
        <div className="mb-8">
          <p className="text-xs font-bold uppercase tracking-[0.2em] text-primary">
            SHABIKIA BET
          </p>

          <h2 className="mt-2 font-display text-3xl font-bold">
            Account Settings
          </h2>

          <p className="mt-2 text-sm text-muted-foreground">
            Keep your personal information up to date and invite
            friends using your referral code.
          </p>
        </div>

        {/* Notifications */}
        {message && (
          <div className="rounded-xl border border-success/30 bg-success/10 px-4 py-3 text-sm text-success">
            {message}
          </div>
        )}

        {errorMessage && (
          <div className="rounded-xl border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive">
            {errorMessage}
          </div>
        )}

        <div className="grid gap-6 lg:grid-cols-2">

          {/* PERSONAL DETAILS */}
          <motion.section
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            className="rounded-2xl border border-border bg-card p-5 shadow-sm sm:p-7"
          >
            <div className="mb-6 flex items-center gap-3">
              <div className="grid size-11 place-items-center rounded-xl bg-primary/10 text-primary">
                <UserRound className="size-5" />
              </div>

              <div>
                <h3 className="font-display text-lg font-bold">
                  Personal Details
                </h3>
                <p className="text-xs text-muted-foreground">
                  Your account information
                </p>
              </div>
            </div>

            <div className="space-y-5">

              {/* Username */}
              <div>
                <label className="mb-2 block text-sm font-semibold">
                  Username
                </label>

                <div className="relative">
                  <UserRound className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />

                  <input
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="Enter username"
                    className="w-full rounded-xl border border-border bg-background py-3 pl-10 pr-4 text-sm outline-none transition-colors focus:border-primary"
                  />
                </div>
              </div>

              {/* Phone */}
              <div>
                <label className="mb-2 block text-sm font-semibold">
                  Phone Number
                </label>

                <div className="relative">
                  <Phone className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />

                  <input
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="2547XXXXXXXX"
                    type="tel"
                    className="w-full rounded-xl border border-border bg-background py-3 pl-10 pr-4 text-sm outline-none transition-colors focus:border-primary"
                  />
                </div>
              </div>

              {/* Email - read only */}
              <div>
                <label className="mb-2 block text-sm font-semibold">
                  Email Address
                </label>

                <div className="relative">
                  <Mail className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />

                  <input
                    value={email}
                    readOnly
                    type="email"
                    className="w-full cursor-not-allowed rounded-xl border border-border bg-secondary/40 py-3 pl-10 pr-4 text-sm text-muted-foreground outline-none"
                  />
                </div>

                <p className="mt-2 text-xs text-muted-foreground">
                  Email address cannot be changed here.
                </p>
              </div>

              <div className="rounded-xl border border-border bg-secondary/40 p-3">
                <div className="flex items-start gap-2">
                  <ShieldCheck className="mt-0.5 size-4 shrink-0 text-success" />

                  <p className="text-xs leading-relaxed text-muted-foreground">
                    You can update your username and phone number
                    directly. Your registered email address remains unchanged.
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={handleSave}
                disabled={saving || !profile}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-primary px-4 py-3 text-sm font-bold text-primary-foreground transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {saving ? (
                  <Loader2 className="size-4 animate-spin" />
                ) : (
                  <Save className="size-4" />
                )}

                {saving ? "Saving Changes..." : "Save Changes"}
              </button>
            </div>
          </motion.section>

          {/* REFERRALS */}
          <motion.section
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.1 }}
            className="rounded-2xl border border-border bg-card p-5 shadow-sm sm:p-7"
          >
            <div className="mb-6 flex items-center gap-3">
              <div className="grid size-11 place-items-center rounded-xl bg-primary/10 text-primary">
                <Gift className="size-5" />
              </div>

              <div>
                <h3 className="font-display text-lg font-bold">
                  Referral Program
                </h3>
                <p className="text-xs text-muted-foreground">
                  Invite friends to SHABIKIA BET
                </p>
              </div>
            </div>

            <div className="rounded-xl border border-border bg-secondary/30 p-5 text-center">
              <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Your Referral Code
              </p>

              {profile?.referral_code ? (
                <>
                  <p className="my-4 font-display text-3xl font-extrabold tracking-[0.15em] text-primary">
                    {profile.referral_code}
                  </p>

                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={copyReferralCode}
                      className="flex items-center justify-center gap-2 rounded-xl border border-border bg-card px-3 py-3 text-sm font-semibold transition-colors hover:bg-secondary"
                    >
                      {copied ? (
                        <Check className="size-4 text-success" />
                      ) : (
                        <Copy className="size-4" />
                      )}

                      {copied ? "Copied" : "Copy Code"}
                    </button>

                    <button
                      type="button"
                      onClick={shareReferralCode}
                      className="flex items-center justify-center gap-2 rounded-xl bg-primary px-3 py-3 text-sm font-bold text-primary-foreground transition-opacity hover:opacity-90"
                    >
                      <Gift className="size-4" />
                      Share
                    </button>
                  </div>

                  <p className="mt-4 text-xs leading-relaxed text-muted-foreground">
                    This is your permanent referral code.
                    It cannot be regenerated once created.
                  </p>
                </>
              ) : (
                <>
                  <div className="my-5">
                    <Gift className="mx-auto size-10 text-muted-foreground" />
                  </div>

                  <p className="mb-4 text-sm text-muted-foreground">
                    You haven't generated your referral code yet.
                  </p>

                  <button
                    type="button"
                    onClick={generateReferralCode}
                    disabled={generating}
                    className="flex w-full items-center justify-center gap-2 rounded-xl bg-primary px-4 py-3 text-sm font-bold text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-50"
                  >
                    {generating ? (
                      <Loader2 className="size-4 animate-spin" />
                    ) : (
                      <Gift className="size-4" />
                    )}

                    {generating
                      ? "Generating..."
                      : "Generate My Referral Code"}
                  </button>
                </>
              )}
            </div>

            {/* Referral statistics */}
            <div className="mt-5 grid grid-cols-2 gap-3">
              <div className="rounded-xl border border-border bg-background p-4">
                <Users className="mb-3 size-5 text-primary" />
                <p className="font-display text-2xl font-bold">
                  {totalReferrals}
                </p>
                <p className="text-xs text-muted-foreground">
                  Total Referrals
                </p>
              </div>

              <div className="rounded-xl border border-border bg-background p-4">
                <ShieldCheck className="mb-3 size-5 text-success" />
                <p className="font-display text-2xl font-bold">
                  {profile?.referral_code ? "Active" : "Not active"}
                </p>
                <p className="text-xs text-muted-foreground">
                  Referral Status
                </p>
              </div>
            </div>

          </motion.section>
        </div>

        {/* REFERRAL HISTORY */}
        <motion.section
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.2 }}
          className="rounded-2xl border border-border bg-card p-5 shadow-sm sm:p-7"
        >
          <div className="mb-5 flex items-center justify-between">
            <div>
              <h3 className="font-display text-lg font-bold">
                Your Referrals
              </h3>
              <p className="mt-1 text-xs text-muted-foreground">
                Showing your five most recent referrals
              </p>
            </div>

            <Users className="size-5 text-primary" />
          </div>

          {referrals.length === 0 ? (
            <div className="rounded-xl border border-dashed border-border py-12 text-center">
              <Users className="mx-auto mb-3 size-9 text-muted-foreground" />

              <p className="text-sm font-semibold">
                No referrals yet
              </p>

              <p className="mt-1 text-xs text-muted-foreground">
                Share your referral code to start inviting friends.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-border text-xs text-muted-foreground">
                    <th className="px-3 py-3 font-semibold">
                      Referral
                    </th>
                    <th className="px-3 py-3 font-semibold">
                      Code Used
                    </th>
                    <th className="px-3 py-3 font-semibold">
                      Date Joined
                    </th>
                  </tr>
                </thead>

                <tbody>
                  {referrals.map((referral, index) => (
                    <tr
                      key={referral.id}
                      className="border-b border-border/60 last:border-0"
                    >
                      <td className="px-3 py-4">
                        <div className="flex items-center gap-2">
                          <span className="grid size-8 place-items-center rounded-lg bg-secondary">
                            <UserRound className="size-4" />
                          </span>

                          <span className="font-medium">
                            Referral #{index + 1}
                          </span>
                        </div>
                      </td>

                      <td className="px-3 py-4 font-mono text-xs">
                        {referral.referral_code}
                      </td>

                      <td className="px-3 py-4 text-xs text-muted-foreground">
                        <span className="inline-flex items-center gap-2">
                          <CalendarDays className="size-3.5" />
                          {new Date(
                            referral.created_at
                          ).toLocaleDateString()}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </motion.section>

      </main>
    </div>
  );
}
