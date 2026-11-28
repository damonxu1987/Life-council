import type { MetadataRoute } from "next";

// Web app manifest. Lets people install Life Council from the browser, and the Android app reads its colours and icons.
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Life Council",
    short_name: "Life Council",
    description: "Your own council of AI advisor bots.",
    start_url: "/",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#faf9f6",
    theme_color: "#c9643f",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
