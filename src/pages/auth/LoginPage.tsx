import React, { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "@/core/auth/useAuth";
import { useGlobalMaintenanceStatus } from "@/core/maintenance/useMaintenance";
import { useAgencyBranding } from "@/components/branding/AgencyBrandingSync";
import { notify } from "@/core/notifications/notificationService";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { ThemeSwitcher } from "@/components/theme/theme-switcher";
import {
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
  CardFooter,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import {
  BusFront,
  Mail,
  Lock,
  Eye,
  EyeOff,
  KeyRound,
  Wrench,
} from "lucide-react";

function errorMessage(error: unknown, fallback: string): string {
  return error instanceof Error ? error.message : fallback;
}

export function LoginPage() {
  const navigate = useNavigate();
  const { signIn, resetPassword, readRememberedEmail } = useAuth();
  const { data: globalMaintenance } = useGlobalMaintenanceStatus();
  const agencyBranding = useAgencyBranding();

  const [email, setEmail] = useState(() => readRememberedEmail());
  const [password, setPassword] = useState("");
  const [rememberMe] = useState(true);
  const [showPassword, setShowPassword] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Forgot password dialog state
  const [isResetOpen, setIsResetOpen] = useState(false);
  const [resetEmail, setResetEmail] = useState("");
  const [isResetting, setIsResetting] = useState(false);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedEmail = email.trim();

    if (!trimmedEmail) {
      notify.warning("Please enter your email address");
      return;
    }
    if (!password) {
      notify.warning("Please enter your password");
      return;
    }

    try {
      setIsSubmitting(true);
      const user = await signIn(trimmedEmail, password, rememberMe);
      notify.success("Welcome back!", `Signed in as ${user.email}`);
      navigate("/home", { replace: true });
    } catch (err: unknown) {
      notify.error(errorMessage(err, "Failed to sign in. Please verify your credentials."));
    } finally {
      setIsSubmitting(false);
    }
  };

  const handlePasswordReset = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = resetEmail.trim() || email.trim();
    if (!trimmed) {
      notify.warning("Please enter your email to receive recovery instructions");
      return;
    }

    try {
      setIsResetting(true);
      await resetPassword(trimmed);
      notify.success("Password reset instructions sent", `Check ${trimmed} for the recovery link.`);
      setIsResetOpen(false);
    } catch (err: unknown) {
      notify.error(errorMessage(err, "Could not send reset email"));
    } finally {
      setIsResetting(false);
    }
  };

  return (
    <div className="relative flex min-h-screen w-full flex-col items-center justify-center overflow-hidden bg-surface-sunken bg-[radial-gradient(ellipse_at_top,var(--brand-subtle)_0%,transparent_58%)] p-4 sm:p-6">
      {/* Top Controls: Theme Switcher */}
      <div className="absolute top-4 right-4 z-10 flex items-center gap-2">
        <ThemeSwitcher compact />
      </div>

      <div className="z-10 flex w-full max-w-[420px] flex-col gap-6">
        {/* Brand Header */}
        <div className="flex flex-col items-center gap-3 text-center">
          <div className="flex size-13 items-center justify-center rounded-2xl bg-brand-gradient text-primary-foreground shadow-elevated ring-4 ring-brand-subtle">
            {agencyBranding?.logo_url ? (
              <img src={agencyBranding.logo_url} alt="" className="size-10 object-contain" />
            ) : (
              <BusFront className="size-6.5 stroke-[2.2]" />
            )}
          </div>
          <div className="space-y-1">
            <h1 className="flex items-center justify-center gap-2 text-2xl font-bold tracking-tight text-foreground">
              {agencyBranding?.display_name || "Navitronix RMS"}
            </h1>
            <p className="text-xs font-medium text-muted-foreground">
              Route Management &amp; Intelligent Passenger Information System
            </p>
          </div>
        </div>

        {/* Global Maintenance Notice (non-blocking so Master / Super Admin can always sign in) */}
        {globalMaintenance?.is_enabled && (
          <Alert variant="warning">
            <Wrench />
            <AlertTitle>
              {globalMaintenance.title?.trim() || "Scheduled Maintenance Active"}
            </AlertTitle>
            <AlertDescription>
              {globalMaintenance.message?.trim() ||
                "Portal access is temporarily restricted to Super Admin / Master accounts while maintenance is underway."}
            </AlertDescription>
          </Alert>
        )}

        {/* Login Card */}
        <Card variant="elevated" className="pt-0">
          <div aria-hidden="true" className="h-1.5 w-full bg-brand-gradient" />
          <CardHeader>
            <CardTitle className="text-lg font-semibold">Sign In</CardTitle>
            <CardDescription>
              Enter your corporate credentials to access the fleet control portal
            </CardDescription>
          </CardHeader>

          <form onSubmit={handleLogin}>
            <CardContent className="pb-4">
              <FieldGroup>
                <Field>
                  <FieldLabel htmlFor="email">Email Address</FieldLabel>
                  <div className="relative">
                    <Mail className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
                    <Input
                      id="email"
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="name@transport.gov.in"
                      autoComplete="email"
                      disabled={isSubmitting}
                      className="h-(--control-height-xl) pl-9 text-sm"
                      required
                    />
                  </div>
                </Field>

                <Field>
                  <div className="flex items-center justify-between gap-2">
                    <FieldLabel htmlFor="password">Password</FieldLabel>
                    <Button
                      type="button"
                      variant="secondary"
                      size="xs"
                      onClick={() => {
                        setResetEmail(email);
                        setIsResetOpen(true);
                      }}
                    >
                      Forgot password?
                    </Button>
                  </div>

                  <div className="relative">
                    <Lock className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
                    <Input
                      id="password"
                      type={showPassword ? "text" : "password"}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Enter your password"
                      autoComplete="current-password"
                      disabled={isSubmitting}
                      className="h-(--control-height-xl) pr-10 pl-9 text-sm"
                      required
                    />
                    <Button
                      type="button"
                      variant="neutral"
                      size="icon-sm"
                      onClick={() => setShowPassword(!showPassword)}
                      className="absolute top-1/2 right-1 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                      aria-label={showPassword ? "Hide password" : "Show password"}
                    >
                      {showPassword ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                    </Button>
                  </div>
                </Field>
              </FieldGroup>
            </CardContent>

            <CardFooter className="flex-col gap-3">
              <Button type="submit" variant="primary" size="xl" disabled={isSubmitting} className="w-full">
                {isSubmitting ? (
                  <>
                    <Spinner data-icon="inline-start" />
                    Authenticating...
                  </>
                ) : (
                  "Sign In"
                )}
              </Button>
            </CardFooter>
          </form>
        </Card>

        {/* Footnote */}
        <p className="text-center text-xs text-muted-foreground">
          &copy; {new Date().getFullYear()} {agencyBranding?.display_name || "Navitronix"}. All rights reserved.
        </p>
      </div>

      <Dialog open={isResetOpen} onOpenChange={setIsResetOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <div className="mb-2 flex size-10 items-center justify-center rounded-xl border border-brand-border/70 bg-brand-subtle text-brand-subtle-foreground shadow-2xs">
              <KeyRound className="size-5" />
            </div>
            <DialogTitle>Reset Password</DialogTitle>
            <DialogDescription>
              Enter your account email to receive a secure link to create a new password.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handlePasswordReset} className="space-y-4">
            <Field>
              <FieldLabel htmlFor="reset-email">Account Email</FieldLabel>
              <Input
                id="reset-email"
                type="email"
                value={resetEmail}
                onChange={(e) => setResetEmail(e.target.value)}
                placeholder="name@transport.gov.in"
                required
              />
            </Field>
            <DialogFooter>
              <Button
                type="button"
                variant="neutral"
                onClick={() => setIsResetOpen(false)}
                disabled={isResetting}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={isResetting}>
                {isResetting ? (
                  <>
                    <Spinner data-icon="inline-start" />
                    Sending...
                  </>
                ) : (
                  "Send Reset Link"
                )}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}

export default LoginPage;
