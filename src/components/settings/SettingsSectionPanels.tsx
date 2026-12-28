import { Link } from "react-router-dom";
import { motion } from "framer-motion";
import {
  Sparkles,
  MessageSquare,
  Bot,
  Database,
  Link2,
  User,
  ChevronRight,
  TrendingUp,
  WifiOff,
  Plug,
} from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { SettingsGeneralSection } from "@/components/settings/SettingsGeneralSection";
import { SettingsDefaultModelsCard } from "@/components/settings/SettingsDefaultModelsCard";
import { SettingsByokCard } from "@/components/settings/SettingsByokCard";
import { WorkspaceExportImport } from "@/components/settings/WorkspaceExportImport";
import { SettingsSectionHeader } from "@/components/settings/SettingsSectionHeader";
import { SettingsStagger, SettingsStaggerItem } from "@/components/settings/SettingsStagger";
import { CustomInstructionsProfileCard } from "@/components/profile/CustomInstructionsProfileCard";
import { ChatAIPreferencesCard } from "@/components/profile/ChatAIPreferencesCard";

import { ShadowTalkModelPanel } from "@/components/profile/ShadowTalkModelPanel";
import { AutoImproveInsights } from "@/components/autoImprove/AutoImproveInsights";
import { OfflineSetup } from "@/components/offline/OfflineSetup";
import { LocalModelStatus } from "@/components/offline/LocalModelStatus";
import { LocalToolsPanel } from "@/components/settings/LocalToolsPanel";
import { OfflineModelManager } from "@/components/settings/OfflineModelManager";


import { DesktopAppSettings } from "@/components/desktop/DesktopAppSettings";
import { useSettingsMotion } from "@/hooks/useSettingsMotion";
import { SettingsHomeGrid } from "@/components/settings/SettingsHomeGrid";
import { SettingsShellCard } from "@/components/settings/SettingsShellCard";

import type { SettingsNavSection } from "@/components/settings/SettingsNav";
import type { SettingsSectionId } from "@/lib/settingsTypes";
import { Brain } from "lucide-react";

export type { SettingsSectionId } from "@/lib/settingsTypes";

interface SettingsSectionPanelsProps {
  section: SettingsSectionId;
  sections: readonly SettingsNavSection[];
  onSelectSection: (id: string) => void;
  learningEnabled: boolean;
  onLearningChange?: (value: boolean) => void;
}

const ACCOUNT_LINKS = [
  { label: "Profile & avatar", href: "/profile?tab=profile", desc: "Name, bio, photo" },
  { label: "Notifications", href: "/profile?tab=notifications", desc: "Email & alerts" },
  { label: "Security & 2FA", href: "/profile?tab=security", desc: "Password, API vault" },
  { label: "Active sessions", href: "/sessions", desc: "Signed-in devices & revoke" },
  { label: "Billing", href: "/profile?tab=billing", desc: "Everything is free" },
  { label: "Activity history", href: "/profile?tab=activity", desc: "Past conversations" },
] as const;

function AnimatedCard({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  const { reduced } = useSettingsMotion();

  return (
    <motion.div
      whileHover={reduced ? undefined : { y: -2 }}
      transition={{ type: "spring", stiffness: 400, damping: 28 }}
      className={className}
    >
      {children}
    </motion.div>
  );
}

export function SettingsSectionPanels({
  section,
  sections,
  onSelectSection,
  learningEnabled,
  onLearningChange,
}: SettingsSectionPanelsProps) {
  if (section === "home") {
    return <SettingsHomeGrid sections={sections} onSelect={onSelectSection} />;
  }

  if (section === "general") {
    return <SettingsGeneralSection />;
  }

  if (section === "personalization") {
    return (
      <SettingsStagger className="space-y-6">
        <SettingsSectionHeader
          icon={Sparkles}
          title="Personalization"
          description="Custom instructions and default style for every conversation"
        />
        <SettingsStaggerItem>
          <AnimatedCard>
            <SettingsDefaultModelsCard />
          </AnimatedCard>
        </SettingsStaggerItem>
        <SettingsStaggerItem>
          <AnimatedCard>
            <CustomInstructionsProfileCard />
          </AnimatedCard>
        </SettingsStaggerItem>
      </SettingsStagger>
    );
  }

  if (section === "chat") {
    return (
      <SettingsStagger className="space-y-6">
        <SettingsSectionHeader
          icon={MessageSquare}
          title="Chat behavior"
          description="Keyboard, display, and how messages are routed"
        />
        <SettingsStaggerItem>
          <AnimatedCard>
            <ChatAIPreferencesCard />
          </AnimatedCard>
        </SettingsStaggerItem>
      </SettingsStagger>
    );
  }

  if (section === "models") {
    return (
      <SettingsStagger className="space-y-6">
        <SettingsSectionHeader
          icon={Bot}
          title="Models & AI"
          description="On-device models, hardware acceleration, and sovereign learning"
        />
        <SettingsStaggerItem>
          <AnimatedCard>
            <SettingsDefaultModelsCard />
          </AnimatedCard>
        </SettingsStaggerItem>
        <SettingsStaggerItem>
          <AnimatedCard>
            <ShadowTalkModelPanel />
          </AnimatedCard>
        </SettingsStaggerItem>
        <SettingsStaggerItem>
          <AnimatedCard>
            <DesktopAppSettings />
          </AnimatedCard>
        </SettingsStaggerItem>
      </SettingsStagger>
    );
  }

  if (section === "data") {
    return (
      <SettingsStagger className="space-y-6">
        <SettingsSectionHeader
          icon={Database}
          title="Data controls"
          description="Learning, analytics consent, and local data"
        />
        <SettingsStaggerItem>
          <AnimatedCard>
            <AutoImproveInsights />
          </AnimatedCard>
        </SettingsStaggerItem>
        <SettingsStaggerItem>
          <AnimatedCard>
            <SettingsShellCard
              title="Adaptive learning"
              description="On-device behavior learning (separate from analytics cookies)"
              icon={Brain}
            >
              <motion.div
                className="flex items-center justify-between p-4 rounded-xl bg-muted/20 border border-border/40"
                whileTap={{ scale: 0.995 }}
              >
                <p className="text-sm font-medium">Enable adaptive learning</p>
                <Switch checked={learningEnabled} onCheckedChange={onLearningChange} />
              </motion.div>
            </SettingsShellCard>
          </AnimatedCard>
        </SettingsStaggerItem>
        <SettingsStaggerItem>
          <AnimatedCard>
            <SettingsShellCard
              title="Workspace export / import"
              description="Sync your chats, templates, and RAG vectors across machines. API keys never leave your browser."
              icon={Database}
            >
              <WorkspaceExportImport />
            </SettingsShellCard>
          </AnimatedCard>
        </SettingsStaggerItem>

      </SettingsStagger>
    );
  }

  if (section === "offline") {
    return (
      <SettingsStagger className="space-y-6">
        <SettingsSectionHeader
          icon={WifiOff}
          title="Local AI (Offline)"
          description="Provision and manage local models to run ShadowTalk fully offline."
        />
        <SettingsStaggerItem>
          <AnimatedCard>
            <OfflineModelManager />
          </AnimatedCard>
        </SettingsStaggerItem>
        <SettingsStaggerItem>
          <AnimatedCard>
            <div className="space-y-6">
              <LocalModelStatus />
              <OfflineSetup />
            </div>
          </AnimatedCard>
        </SettingsStaggerItem>
      </SettingsStagger>
    );
  }

  if (section === "localtools") {
    return (
      <SettingsStagger className="space-y-6">
        <SettingsSectionHeader
          icon={Plug}
          title="Local Tools"
          description="Pair your local MCP bridge, control tool permissions, and choose how document context is embedded."
        />
        <SettingsStaggerItem>
          <AnimatedCard>
            <LocalToolsPanel />
          </AnimatedCard>
        </SettingsStaggerItem>
      </SettingsStagger>
    );
  }

  // Connections — the nav entry previously fell through to the Account panel
  // (no explicit branch), so clicking "Connections: API keys & integrations"
  // rendered account rows instead. The BYOK card ("Your own API key" + the
  // Hugging Face account link) IS the connections surface — it lives here now
  // instead of being duplicated under Personalization.
  if (section === "connections") {
    return (
      <SettingsStagger className="space-y-6">
        <SettingsSectionHeader
          icon={Link2}
          title="Connections"
          description="API keys & account integrations — keys are stored on this device only"
        />
        <SettingsStaggerItem>
          <AnimatedCard>
            <SettingsByokCard />
          </AnimatedCard>
        </SettingsStaggerItem>
      </SettingsStagger>
    );
  }



  // Fall-through = "account" only: every other section id in SECTIONS has an
  // explicit branch above (growth was removed — it never had a panel).
  return (
    <SettingsStagger className="space-y-6">
      <SettingsSectionHeader
        icon={User}
        title="Account"
        description="Profile, billing (free), security, and notifications"
      />
      <SettingsStaggerItem>
        <Card className="glass border-border/50 card-glass divide-y divide-border/40 overflow-hidden">
          {ACCOUNT_LINKS.map((row, i) => (
            <motion.div
              key={row.href}
              initial={{ opacity: 0, x: -8 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ delay: 0.05 + i * 0.04 }}
            >
              <Link
                to={row.href}
                className="group flex items-center justify-between px-5 py-4 hover:bg-primary/5 transition-colors"
              >
                <div>
                  <p className="text-sm font-medium group-hover:text-primary transition-colors">
                    {row.label}
                  </p>
                  <p className="text-xs text-muted-foreground">{row.desc}</p>
                </div>
                <ChevronRight className="h-4 w-4 text-muted-foreground group-hover:text-primary group-hover:translate-x-0.5 transition-all" />
              </Link>
            </motion.div>
          ))}
        </Card>
      </SettingsStaggerItem>
    </SettingsStagger>
  );
}
