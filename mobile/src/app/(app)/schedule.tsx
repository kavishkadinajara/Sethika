import { useState } from "react";

import { usePermissions } from "@/auth/permission-provider";
import { useSession } from "@/auth/session-provider";
import { Screen, ScreenHeader } from "@/components/screen";
import { ScheduleView } from "@/components/services/schedule-view";
import { useI18n } from "@/i18n/i18n-provider";
import { mayOpenSchedule } from "@/services/schedule";

/** My schedule: a religious leader's assignments, with accept and decline (Phase F slice F.12). */
export default function ScheduleScreen() {
  const { t } = useI18n();
  const [pulls, setPulls] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const session = useSession();
  const { can } = usePermissions();
  const institution = session.status === "authenticated" ? session.activeInstitution : null;

  return (
    <Screen
      edges={["top"]}
      refreshing={refreshing}
      onRefresh={
        mayOpenSchedule(session, can)
          ? () => {
              setRefreshing(true);
              setPulls((count) => count + 1);
            }
          : undefined
      }
    >
      <ScreenHeader title={t("Services.schedule.title")} voice={t("Services.schedule.intro")} />
      {/* Keyed: one institution's assignments must never show, or be answered, under another's name. */}
      <ScheduleView key={institution} refreshKey={pulls} onSettled={() => setRefreshing(false)} />
    </Screen>
  );
}
