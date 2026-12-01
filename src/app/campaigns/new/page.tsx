import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/current-user";
import AppNav from "@/components/AppNav";
import NewCampaignForm from "@/components/NewCampaignForm";

export const dynamic = "force-dynamic";

export default async function NewCampaignPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");

  return (
    <div className="auth-page cp">
      <AppNav loggedIn isAdmin={user.role === "ADMIN"} />

      <main className="wrap cp-main">
        {user.role !== "CREATOR" ? (
          <div className="panel" style={{ maxWidth: 560 }}>
            <h2>Creator accounts only</h2>
            <p className="panel-text">
              Only accounts created as a creator can start a campaign. Sign up
              again with the creator option to try it.
            </p>
            <Link href="/campaigns" className="btn">
              Back to campaigns
            </Link>
          </div>
        ) : (
          <>
            <div className="cp-head">
              <div>
                <h1 className="cp-title">Start a campaign</h1>
                <p className="cp-sub">
                  Set a goal, say how you will share your earnings, and break
                  the money into milestones.
                </p>
              </div>
            </div>
            <NewCampaignForm />
          </>
        )}
      </main>
    </div>
  );
}
