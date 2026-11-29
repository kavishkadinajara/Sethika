import { useCallback, useEffect, useState, type ReactNode } from "react";
import { StyleSheet, View } from "react-native";

import { useSession } from "@/auth/session-provider";
import { localName } from "@/bookings/names";
import { useDates } from "@/bookings/use-dates";
import { Failed, Loading } from "@/components/bookings/states";
import { Text } from "@/components/text";
import { useGivingApi } from "@/giving/api";
import { givingErrorKey } from "@/giving/gift";
import { formatAmount, formatQuantity } from "@/giving/needs";
import type { Receipt } from "@/giving/types";
import { useI18n } from "@/i18n/i18n-provider";
import { colomboParts } from "@/services/time";
import { bowl, spacing } from "@/theme/colors";
import { usePalette } from "@/theme/use-theme";

import { useGiftText } from "./my-giving";

/**
 * One of the donor's receipts (plan 09, M4), read on their own session: the API answers 404 for
 * anyone else's. A voided gift says VOID, why and when. It acknowledges a gift; it is not a tax
 * receipt. Printing stays on the web (F82).
 */
export function ReceiptView({ publicId }: { publicId: string }) {
  const { t } = useI18n();
  const session = useSession();
  const api = useGivingApi();
  const [receipt, setReceipt] = useState<Receipt | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const mine = session.status === "authenticated" && !session.activeInstitution;

  const load = useCallback(async () => {
    setFailure(null);
    const result = await api.getMyReceipt(publicId);
    if (result.ok) setReceipt(result.value);
    else setFailure(t(givingErrorKey(result.failure)));
  }, [api, publicId, t]);

  useEffect(() => {
    // Loading the receipt is what this view is for.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (mine) void load();
  }, [load, mine]);

  if (session.status === "loading") return <Loading />;
  if (!mine) return <Text>{t("Giving.receipt.signIn")}</Text>;
  if (failure) return <Failed message={failure} onRetry={() => void load()} />;
  if (!receipt) return <Loading />;
  return <ReceiptCard receipt={receipt} />;
}

function ReceiptCard({ receipt }: { receipt: Receipt }) {
  const { t, language } = useI18n();
  const dates = useDates();
  const palette = usePalette();
  const { money, method } = useGiftText();
  const place = receipt.institution;
  const recorded = colomboParts(receipt.recordedAt);

  return (
    <View
      accessibilityLabel={t("Giving.receipt.label", { receiptNo: receipt.receiptNo })}
      style={[styles.receipt, { backgroundColor: palette.surface, borderColor: palette.hairline }]}
    >
      {receipt.isVoided && (
        <View accessibilityRole="alert" style={[styles.void, { borderColor: palette.danger, backgroundColor: palette.dangerSoft }]}>
          <Text variant="title" style={{ color: palette.danger, letterSpacing: 4 }}>
            {t("Giving.receipt.void")}
          </Text>
          {receipt.voidedAt && (
            <Text>{t("Giving.receipt.voidedOn", { date: dates.full(colomboParts(receipt.voidedAt).date), name: receipt.voidedByName ?? "" })}</Text>
          )}
          <Text>{t("Giving.receipt.voidReason", { reason: receipt.voidReason ?? "" })}</Text>
        </View>
      )}

      <View style={[styles.header, { borderBottomColor: palette.hairline }]}>
        <Text variant="title" style={{ color: palette.brand }}>
          {localName(language, place)}
        </Text>
        <Text variant="muted">{[place.addressLine1, place.addressLine2, place.city].filter(Boolean).join(", ")}</Text>
        <Text variant="muted">{place.phone}</Text>
      </View>

      <View style={styles.titleRow}>
        <Text variant="heading">{t("Giving.receipt.title")}</Text>
        <Text variant="heading" selectable>
          {receipt.receiptNo}
        </Text>
      </View>

      <Row term={t("Giving.receipt.receivedFrom")}>{receipt.donorName}</Row>
      {receipt.kind === "Money" ? (
        <>
          <Row term={t("Giving.receipt.amount")}>
            <Text variant="title">{money(receipt.amount ?? 0)}</Text>
          </Row>
          {method(receipt.method) && <Row term={t("Giving.receipt.method")}>{method(receipt.method)}</Row>}
        </>
      ) : (
        <>
          <Row term={t("Giving.receipt.items")}>{receipt.items ?? ""}</Row>
          {receipt.quantity !== null && <Row term={t("Giving.receipt.quantity")}>{formatQuantity(receipt.quantity)}</Row>}
          {receipt.estimatedValue !== null && <Row term={t("Giving.receipt.estimatedValue")}>{t("Giving.money", { amount: formatAmount(receipt.estimatedValue) })}</Row>}
        </>
      )}
      <Row term={t("Giving.receipt.given")}>{dates.full(colomboParts(receipt.donatedAt).date)}</Row>
      {receipt.note && <Row term={t("Giving.receipt.note")}>{receipt.note}</Row>}
      <Row term={t("Giving.receipt.recordedBy")}>
        {t("Giving.receipt.recordedOn", { name: receipt.recordedByName, date: dates.full(recorded.date), time: recorded.time })}
      </Row>

      <Text variant="voice">{t("Giving.receipt.thanks")}</Text>
      <View style={[styles.footer, { borderTopColor: palette.hairline }]}>
        <Text variant="muted">{t("Giving.receipt.notTax")}</Text>
      </View>
    </View>
  );
}

function Row({ term, children }: { term: string; children: ReactNode }) {
  return (
    <View style={styles.row}>
      <Text variant="label" style={styles.term}>
        {term}
      </Text>
      {typeof children === "string" ? <Text>{children}</Text> : children}
    </View>
  );
}

const styles = StyleSheet.create({
  receipt: { ...bowl, borderWidth: 1, padding: spacing.md, gap: spacing.md },
  void: { borderWidth: 2, borderRadius: 12, padding: spacing.md, gap: spacing.xs },
  header: { gap: 2, borderBottomWidth: 1, paddingBottom: spacing.md },
  titleRow: { flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", gap: spacing.sm },
  row: { gap: 2 },
  term: { opacity: 0.75 },
  footer: { borderTopWidth: 1, paddingTop: spacing.md },
});
