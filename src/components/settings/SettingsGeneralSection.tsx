import { motion } from "framer-motion";
import { Badge } from "@/components/ui/badge";
import { Moon, Palette, Settings } from "lucide-react";
import { SettingsSectionHeader } from "@/components/settings/SettingsSectionHeader";
import { SettingsStagger, SettingsStaggerItem } from "@/components/settings/SettingsStagger";
import { SettingsShellCard } from "@/components/settings/SettingsShellCard";
import { useSettingsMotion } from "@/hooks/useSettingsMotion";
import { cn } from "@/lib/utils";

function SettingRow({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  const { reduced } = useSettingsMotion();

  return (
    <motion.div
      className={className}
      whileHover={reduced ? undefined : { backgroundColor: "hsl(var(--muted) / 0.35)" }}
      transition={{ duration: 0.2 }}
    >
      {children}
    </motion.div>
  );
}

/**
 * General — appearance only.
 *
 * The previous "Display language" selector (6 languages) and "Compact mode"
 * toggle were removed: neither had any effect. `getUiLanguage` had no
 * consumer at all (ShadowTalk is English-only — there is no i18n layer), and
 * `getUiCompactMode` was written by this card and the profile Preferences
 * tab but never read by any layout code, so both controls silently did
 * nothing. The theme dropdown had a single option behind a
 * `forcedTheme="dark"` ThemeProvider — replaced with a static status row so
 * every control that REMAINS on this page actually does something.
 */
export function SettingsGeneralSection() {
  return (
    <SettingsStagger className="space-y-6">
      <SettingsSectionHeader
        icon={Settings}
        title="General"
        description="Appearance — the sovereign dark theme, always on"
      />

      <SettingsStaggerItem>
        <SettingsShellCard
          title="ShadowTalk Dark"
          description="Sovereign neural theme optimized for long sessions"
          icon={Palette}
          highlight
          contentClassName="space-y-4"
        >
          <div
            className={cn(
              "relative h-28 rounded-xl overflow-hidden border border-primary/30",
              "bg-gradient-to-br from-primary/30 via-background to-secondary/20",
            )}
          >
            <div className="absolute inset-0 bg-[radial-gradient(circle_at_30%_20%,hsl(var(--primary)/0.4),transparent_50%)]" />
            <Moon className="absolute bottom-3 right-3 h-8 w-8 text-primary/80" />
          </div>
          <SettingRow className="flex items-center justify-between gap-3 rounded-xl p-3 -mx-1">
            <div className="flex items-center gap-2">
              <Moon className="h-4 w-4 text-primary" />
              <span className="text-sm font-medium">Active theme</span>
            </div>
            <Badge
              variant="outline"
              className="border-primary/40 bg-primary/15 text-primary"
            >
              ShadowTalk Dark
            </Badge>
          </SettingRow>
        </SettingsShellCard>
      </SettingsStaggerItem>
    </SettingsStagger>
  );
}
