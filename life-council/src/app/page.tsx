import { redirect } from "next/navigation";
import { supabaseServer } from "@/lib/supabase/server";
import { isAllowed, dailyLimit } from "@/lib/access";
import App from "@/components/App";

export const dynamic = "force-dynamic";

export default async function Home() {
  const supabase = await supabaseServer();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  if (!isAllowed(user.email)) {
    return (
      <main className="login"><div className="loginCard">
        <h1>Not invited yet</h1>
        <p className="mut">{user.email} isn&apos;t on this app&apos;s guest list. Ask the person who shared it to add you.</p>
        <form action="/auth/signout" method="post"><button className="btn wide">Sign out</button></form>
      </div></main>
    );
  }
  return <App email={user.email ?? ""} limit={dailyLimit()} />;
}
