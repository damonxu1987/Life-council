import type { MetadataRoute } from "next";

// Makes Life Council installable as an app (home screen, dock, Start menu).
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Life Council",
    short_name: "Life Council",
    description: "Your own council of AI advisor bots for life's decisions.",
    id: "/",
    start_url: "/",
    scope: "/",
    display: "standalone",
    orientation: "any",
    // Android paints the system navigation bar (below the chat) and the splash screen with these. A manifest can't
    // follow the phone's light/dark setting, so it uses the dark background; the status bar follows the page's
    // theme-color meta tags, which do switch.
    background_color: "#1f1e1c",
    theme_color: "#1f1e1c",
    categories: ["lifestyle", "productivity"],
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    shortcuts: [{ name: "New council", url: "/?new=1", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] }],
  };
}
