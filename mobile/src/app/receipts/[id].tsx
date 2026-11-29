import { useLocalSearchParams } from "expo-router";

import { ReceiptView } from "@/components/giving/receipt-view";
import { Screen } from "@/components/screen";

/** /receipts/{publicId}, the web's address for a receipt. Only its public id travels in the route. */
export default function ReceiptScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return (
    <Screen edges={["bottom"]}>
      <ReceiptView key={id} publicId={id} />
    </Screen>
  );
}
