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
    background_color: "#faf9f6",
    theme_color: "#faf9f6",
    categories: ["lifestyle", "productivity"],
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    shortcuts: [{ name: "New council", url: "/?new=1", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] }],
  };
}
