import { useState } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { Settings, Palette, Moon } from "lucide-react";
import { DesktopAppSettings } from "@/components/desktop/DesktopAppSettings";
import { AutoImproveInsights } from "@/components/autoImprove/AutoImproveInsights";
import { isLearningEnabled, setLearningEnabled } from "@/lib/autoImprove/learningConsent";

import { SettingsStagger } from "@/components/settings/SettingsStagger";

/**
 * Profile → Preferences.
 *
 * The "Compact Mode" toggle and the "Language & Region" card were removed:
 * neither had any effect on the app (getUiCompactMode/getUiLanguage are only
 * ever written, never read — ShadowTalk ships English-only and no compact
 * stylesheet consumer exists). The theme dropdown had a single option behind
 * a forcedTheme="dark" ThemeProvider — replaced with a static status row.
 */
export const PreferencesTab = () => {
  const [learningEnabled, setLearningEnabledState] = useState(isLearningEnabled());

  return (
    <SettingsStagger className="space-y-6">
      <AutoImproveInsights />

      <Card className="card-glass border-border/50">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Settings className="h-5 w-5 text-primary" /> Adaptive learning
          </CardTitle>
          <CardDescription>On-device behavior learning (separate from analytics cookies)</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="flex items-center justify-between p-4 rounded-xl hover:bg-muted/30 transition-colors">
            <div>
              <p className="font-medium text-sm">Enable adaptive learning</p>
              <p className="text-xs text-muted-foreground">Tune chat defaults from how you use ShadowTalk</p>
            </div>
            <Switch
              checked={learningEnabled}
              onCheckedChange={(v) => {
                setLearningEnabled(v);
                setLearningEnabledState(v);
              }}
            />
          </div>
        </CardContent>
      </Card>

      {/* Appearance — theme is forced dark app-wide; status row, not a fake selector */}
      <Card className="card-glass border-border/50">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Palette className="h-5 w-5 text-primary" /> Appearance
          </CardTitle>
          <CardDescription>Customize how the app looks and feels</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="flex items-center justify-between p-4 rounded-xl hover:bg-muted/30 transition-colors">
            <div className="flex items-center gap-3">
              <div className="p-2 rounded-lg bg-primary/10">
                <Moon className="h-4 w-4 text-primary" />
              </div>
              <div>
                <p className="font-medium text-sm">Theme</p>
                <p className="text-xs text-muted-foreground">ShadowTalk uses the sovereign dark brand theme</p>
              </div>
            </div>
            <Badge
              variant="outline"
              className="border-primary/40 bg-primary/15 text-primary"
            >
              ShadowTalk Dark
            </Badge>
          </div>
        </CardContent>
      </Card>

      <DesktopAppSettings />
    </SettingsStagger>
  );
};
