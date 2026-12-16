import { Component, useState, type ErrorInfo, type ReactNode } from "react";
import { BrowserRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { LanguageConfigProvider } from "@/features/fontSettings";
import { TooltipProvider } from "@/components/ui/tooltip";
import { OrganizationThemeSync } from "@/components/theme/OrganizationThemeSync";
import { AgencyBrandingSync } from "@/components/branding/AgencyBrandingSync";
import { ErrorState } from "@/components/common/StateFeedback";
import { NotificationToastContainer } from "./NotificationToastContainer";

interface AppProvidersProps {
  children: ReactNode;
}

class AppErrorBoundary extends Component<
  { children: ReactNode },
  { hasError: boolean; message: string | null }
> {
  state: { hasError: boolean; message: string | null } = {
    hasError: false,
    message: null,
  };

  static getDerivedStateFromError(error: Error): { hasError: boolean; message: string | null } {
    return {
      hasError: true,
      message: error?.message || "An unexpected UI error occurred.",
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("Unhandled UI error caught by AppErrorBoundary:", error, info.componentStack);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="grid min-h-[100dvh] w-full place-items-center bg-background p-6 text-foreground">
          <ErrorState
            className="max-w-md"
            title="Something went wrong"
            message={this.state.message ?? "Please reload the page to continue."}
            onRetry={() => {
              this.setState({ hasError: false, message: null });
              window.location.reload();
            }}
            retryLabel="Reload page"
          />
        </div>
      );
    }
    return this.props.children;
  }
}

export function AppProviders({ children }: AppProvidersProps) {
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            staleTime: 1000 * 60 * 5, // 5 minutes
            retry: 1,
            refetchOnWindowFocus: false,
          },
        },
      })
  );

  return (
    <AppErrorBoundary>
      <QueryClientProvider client={queryClient}>
        <LanguageConfigProvider>
          <TooltipProvider>
            <BrowserRouter>
              <AgencyBrandingSync>
                <OrganizationThemeSync />
                {children}
                <NotificationToastContainer />
              </AgencyBrandingSync>
            </BrowserRouter>
          </TooltipProvider>
        </LanguageConfigProvider>
      </QueryClientProvider>
    </AppErrorBoundary>
  );
}
