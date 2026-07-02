import { getProfile } from "@/lib/profile";
import { getServerDict } from "@/lib/i18n/server";
import { SettingsForm } from "@/components/settings-form";

export const dynamic = "force-dynamic";

export default async function SettingsPage() {
  const { dict } = getServerDict();
  const profile = await getProfile();

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold tracking-tight">
        {dict.settings.title}
      </h1>
      <SettingsForm profile={profile} />
    </div>
  );
}
