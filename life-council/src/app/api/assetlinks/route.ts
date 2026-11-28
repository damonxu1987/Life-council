import { NextResponse } from "next/server";

// Served at /.well-known/assetlinks.json (see next.config.ts). It tells Android that the Life Council app may open
// this site full screen, without a browser bar. ANDROID_CERT_SHA256 holds the app's signing-certificate fingerprint(s),
// comma-separated; the Android build prints it. Fingerprints are public, not secrets.
export const dynamic = "force-dynamic";

export function GET() {
  const pkg = process.env.ANDROID_PACKAGE || "app.lifecouncil.android";
  const prints = (process.env.ANDROID_CERT_SHA256 || "").split(",").map((s) => s.trim().toUpperCase()).filter(Boolean);
  const body = prints.length
    ? [{ relation: ["delegate_permission/common.handle_all_urls"], target: { namespace: "android_app", package_name: pkg, sha256_cert_fingerprints: prints } }]
    : [];
  return NextResponse.json(body, { headers: { "Cache-Control": "public, max-age=300" } });
}
