import { useState } from "react";
export default function InstallApp({ fr }: { fr: boolean }) {
  const [manual, set] = useState(false);
  if (
    window.matchMedia("(display-mode: standalone)").matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone
  )
    return null;
  return (
    <div style={{ marginBlock: 10 }}>
      <button
        type="button"
        style={{
          border: "1px solid currentColor",
          borderRadius: 12,
          padding: "10px 16px",
          minHeight: 44,
          fontWeight: 700,
        }}
        onClick={async () => {
          const shell = window as Window & {
            fixMyDoorInstall?: {
              prompt: () => Promise<void>;
              userChoice: Promise<unknown>;
            } | null;
          };
          if (shell.fixMyDoorInstall) {
            const event = shell.fixMyDoorInstall;
            shell.fixMyDoorInstall = null;
            try {
              await event.prompt();
              await event.userChoice;
              return;
            } catch {}
          }
          set(!manual);
        }}
      >
        {fr ? "Installer FixMyDoor" : "Install FixMyDoor"}
      </button>
      {manual && (
        <p role="status">
          {fr
            ? "iPhone · Safari → Partager → Sur l’écran d’accueil. Android · Chrome → Menu → Ajouter à l’écran d’accueil."
            : "iPhone · Safari → Share → Add to Home Screen. Android · Chrome → Menu → Add to Home screen."}
        </p>
      )}
    </div>
  );
}
