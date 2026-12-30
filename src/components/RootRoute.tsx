import { Navigate } from "react-router-dom";
import { useAuth } from "@/components/AuthProvider";
import Index from "@/pages/Index";
import { PageLoader } from "@/components/PageLoader";
import { shouldSkipLandingForReturnVisitor } from "@/lib/growth/firstVisit";
import { recordLandingView } from "@/lib/growth/funnelEvents";
import { useEffect } from "react";

/**
 * Root route. First-time anonymous visitors see the marketing home at `/home`
 * (keeping it indexable for search engines); signed-in users and returning
 * visitors who already chatted go straight to `/chatbot`.
 */
export default function RootRoute() {
  const { loading, user } = useAuth();

  useEffect(() => {
    if (!loading) recordLandingView("/");
  }, [loading]);

  if (loading) return <PageLoader />;
  // Signed-in users skip marketing entirely.
  if (user) return <Navigate to="/chatbot" replace />;
  if (shouldSkipLandingForReturnVisitor()) return <Navigate to="/chatbot" replace />;
  return <Index />;
}
