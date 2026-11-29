import { useState } from "react";

import { MyGiving } from "@/components/giving/my-giving";
import { Screen } from "@/components/screen";

/** My giving: the donor's gifts with their receipts, and their pledges (F82). Opened from Profile. */
export default function MyGivingScreen() {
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
      <MyGiving refreshKey={pulls} onSettled={() => setRefreshing(false)} />
    </Screen>
  );
}
