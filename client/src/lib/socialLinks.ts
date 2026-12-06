import { Facebook, Instagram, Twitter } from "lucide-react";

export const SOCIAL_LINKS = [
  {
    platform: "instagram",
    label: "Instagram",
    href: "https://www.instagram.com/fixmydoor_services?igsh=MWpqdXVmZDI2a3dyYw%3D%3D&utm_source=fixmydoor.ca&utm_medium=social_link&utm_campaign=montreal_quebec_canada",
    Icon: Instagram,
  },
  {
    platform: "x",
    label: "X (Twitter)",
    href: "https://x.com/fixmydoor?s=11",
    Icon: Twitter,
  },
  {
    platform: "facebook",
    label: "Facebook",
    href: "https://www.facebook.com/share/1Mc9zS8fXa/?mibextid=wwXIfr",
    Icon: Facebook,
  },
] as const;
