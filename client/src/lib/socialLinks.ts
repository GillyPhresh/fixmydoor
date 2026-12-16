import { createElement, type SVGProps } from "react";
import { Facebook, Instagram, Linkedin } from "lucide-react";

function brandIcon(d: string) {
  return function BrandIcon(props: SVGProps<SVGSVGElement>) {
    return createElement("svg", { viewBox: "0 0 24 24", width: 20, height: 20, fill: "currentColor", ...props },
      createElement("path", { d, fillRule: "evenodd" }));
  };
}

const X = brandIcon("M18.9 2H22l-7.6 8.7L23 22h-6.8l-5.3-7L4.8 22H1.6l7.9-9L1.2 2h7l4.8 6.4L18.9 2Zm-1.6 18h1.9L7.1 3.9H5L17.3 20Z");
const TikTok = brandIcon("M13 2h3.5A5.4 5.4 0 0 0 22 7.4V11a9 9 0 0 1-5.5-1.8v6.5a6.7 6.7 0 1 1-6.7-6.8l1 .1v3.8a3.1 3.1 0 1 0 2.2 3V2Z");
const WhatsApp = brandIcon("M12 1a11 11 0 0 0-9.6 16.4L1 23l5.8-1.5A11 11 0 1 0 12 1Zm0 2a9 9 0 1 1-4.9 16.6l-3.3.9.9-3.4A9 9 0 0 1 12 3ZM8 7c-.5 0-1.5 1.1-1.5 2.5 0 2.6 4.1 7.6 8.3 7.6 1.5 0 2.6-1 2.7-2.3 0-.3-2.9-1.8-3.2-1.6l-1.2 1.4a8 8 0 0 1-3.8-3.4l1-1.3L9.1 7H8Z");

export const SOCIAL_LINKS = [
  { platform:"instagram", label:"Instagram", href:"https://www.instagram.com/fixmydoor_services/", Icon:Instagram },
  { platform:"facebook", label:"Facebook", href:"https://www.facebook.com/share/1Mc9zS8fXa/?mibextid=wwXIfr", Icon:Facebook },
  { platform:"x", label:"X", href:"https://x.com/fixmydoor", Icon:X },
  { platform:"tiktok", label:"TikTok", href:undefined, Icon:TikTok },
  { platform:"linkedin", label:"LinkedIn", href:undefined, Icon:Linkedin },
  { platform:"whatsapp", label:"WhatsApp", href:"https://wa.me/233242011305", Icon:WhatsApp },
] as const;
