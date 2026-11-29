import { useState } from "react";

import { NeedsBoard } from "@/components/giving/needs-board";
import { Screen, ScreenHeader } from "@/components/screen";
import { useI18n } from "@/i18n/i18n-provider";

/** The needs board (plan 09, M12): every institution's open needs, open to anyone (F81). */
export default function NeedsScreen() {
  const { t } = useI18n();
  const [pulls, setPulls] = useState(0);
  const [refreshing, setRefreshing] = useState(false);

  return (
    <Screen
      edges={["bottom"]}
      refreshing={refreshing}
      onRefresh={() => {
        setRefreshing(true);
        setPulls((count) => count + 1);
      }}
    >
      <ScreenHeader title={t("Giving.board.title")} voice={t("Giving.board.intro")} />
      <NeedsBoard refreshKey={pulls} onSettled={() => setRefreshing(false)} />
    </Screen>
  );
}
