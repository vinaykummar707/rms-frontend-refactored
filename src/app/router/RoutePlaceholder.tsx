import { useParams, useLocation } from "react-router-dom";
import { useAuthStore } from "@/core/auth/authStore";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";

interface RoutePlaceholderProps {
  title: string;
  path: string;
  description?: string;
  roles?: readonly string[];
}

export function RoutePlaceholder({
  title,
  path,
  description,
  roles = [],
}: RoutePlaceholderProps) {
  const params = useParams();
  const location = useLocation();
  const user = useAuthStore((state) => state.user);

  return (
    <div className="flex h-full min-h-[400px] w-full flex-col items-center justify-center p-6">
      <Card className="w-full max-w-md">
        <CardHeader className="text-center">
          <div className="mx-auto mb-2">
            <Badge variant="info">Route Boundary</Badge>
          </div>
          <CardTitle className="text-xl">{title}</CardTitle>
          <CardDescription className="font-mono text-xs">{path}</CardDescription>
          {description && <p className="pt-1 text-sm text-muted-foreground">{description}</p>}
        </CardHeader>

        <CardContent className="space-y-4">
          <Separator />
          <div className="space-y-2 text-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="text-muted-foreground">Current User</span>
              <span className="font-mono font-medium text-foreground">
                {user?.email || "Anonymous"}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-muted-foreground">Active Role</span>
              <span className="font-mono font-medium text-foreground">
                {user?.role?.name || "None"}
              </span>
            </div>

            {roles.length > 0 && (
              <div className="space-y-1.5 pt-2">
                <span className="block text-muted-foreground">Permitted Roles</span>
                <div className="flex flex-wrap gap-1.5">
                  {roles.map((r) => (
                    <Badge key={r} variant="secondary" className="font-mono">
                      {r}
                    </Badge>
                  ))}
                </div>
              </div>
            )}

            {Object.keys(params).length > 0 && (
              <div className="space-y-1.5 pt-2">
                <span className="block text-muted-foreground">Route Params</span>
                <pre className="overflow-x-auto rounded-md bg-muted p-2 font-mono text-xs">
                  {JSON.stringify(params, null, 2)}
                </pre>
              </div>
            )}

            {location.search && (
              <div className="space-y-1 pt-2">
                <span className="block text-muted-foreground">Query Params</span>
                <span className="break-all font-mono text-muted-foreground">
                  {location.search}
                </span>
              </div>
            )}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
