import { router } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";

import { usePermissions } from "@/auth/permission-provider";
import { useSession } from "@/auth/session-provider";
import { inLocale } from "@/bookings/names";
import { useDates } from "@/bookings/use-dates";
import { EmptyState, Failed, Loading } from "@/components/bookings/states";
import { Button } from "@/components/button";
import { Icon } from "@/components/icon";
import { Card, FormError, SectionTitle } from "@/components/screen";
import { Text } from "@/components/text";
import { useGivingApi } from "@/giving/api";
import { givingErrorKey } from "@/giving/gift";
import { formatAmount, formatQuantity } from "@/giving/needs";
import type { DonationKind, MyDonation, MyPledge, NeedLookups } from "@/giving/types";
import { useI18n } from "@/i18n/i18n-provider";
import { colomboParts } from "@/services/time";
import { radius, spacing } from "@/theme/colors";
import { usePalette } from "@/theme/use-theme";

import { useLookupName } from "./institution-needs";

/** The methods with a name in the messages: the counter's and the gateway's (14_GivingLookups.sql). */
const METHODS = ["CASH", "BANK_TRANSFER", "CHEQUE", "CARD", "PAYHERE"] as const;

type Gift = { kind: DonationKind; amount: number | null; items: string | null; quantity: number | null };

/** A gift in words: "LKR 5,000.00", or the items as staff typed them with how many (the web's useGiftText). */
export function useGiftText() {
  const { t } = useI18n();
  const money = useCallback((amount: number) => t("Giving.money", { amount: formatAmount(amount) }), [t]);
  const method = useCallback(
    (code: string | null) => (code && (METHODS as readonly string[]).includes(code) ? t(`Giving.methods.${code as (typeof METHODS)[number]}`) : null),
    [t],
  );
  const gift = useCallback(
    (g: Gift) =>
      g.kind === "Money"
        ? money(g.amount ?? 0)
        : g.quantity !== null
          ? t("Giving.itemsCounted", { items: g.items ?? "", count: formatQuantity(g.quantity) })
          : (g.items ?? ""),
    [t, money],
  );
  return { money, method, gift };
}

/**
 * The donor's own giving (plan 09, M18, §5), as the web's My giving: every gift an institution
 * recorded for them, newest first, each with its receipt, then their pledges, each cancellable
 * until it is delivered. A voided gift stays, marked.
 */
export function MyGiving({ refreshKey = 0, onSettled }: { refreshKey?: number; onSettled?: () => void }) {
  const { t } = useI18n();
  const session = useSession();

  if (session.status === "loading") return <Loading />;
  if (session.status !== "authenticated") return <Text>{t("Giving.receipt.signIn")}</Text>;
  if (session.activeInstitution) return <Text>{t("Giving.pledge.institutionSession")}</Text>;
  return (
    <>
      <Gifts refreshKey={refreshKey} onSettled={onSettled} />
      <Pledges refreshKey={refreshKey} />
    </>
  );
}

function Gifts({ refreshKey, onSettled }: { refreshKey: number; onSettled?: () => void }) {
  const { t, language } = useI18n();
  const api = useGivingApi();
  const dates = useDates();
  const palette = usePalette();
  const { gift } = useGiftText();
  const [rows, setRows] = useState<MyDonation[] | null>(null);
  const [failure, setFailure] = useState<string | null>(null);

  const load = useCallback(async () => {
    const result = await api.listMyDonations();
    if (result.ok) {
      setFailure(null);
      setRows(result.value);
    } else setFailure(t(givingErrorKey(result.failure)));
    onSettled?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [api, t]);

  useEffect(() => {
    // Loading the donor's gifts is what this view is for; refreshKey asks again.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load, refreshKey]);

  return (
    <View style={styles.section}>
      <SectionTitle>{t("Giving.mine.title")}</SectionTitle>
      <Text variant="muted">{t("Giving.mine.intro")}</Text>
      {failure && !rows ? (
        <Failed message={failure} onRetry={() => void load()} />
      ) : !rows ? (
        <Loading />
      ) : rows.length === 0 ? (
        <EmptyState message={t("Giving.mine.none")} />
      ) : (
        rows.map((row) => (
          <Card key={row.publicId}>
            <View style={[styles.card, row.isVoided && styles.voided]} testID={`gift-${row.receiptNo}`}>
              <View style={styles.titleRow}>
                <Text variant="heading" style={styles.grow}>
                  {gift(row)}
                </Text>
                {row.isVoided && (
                  <View style={[styles.tag, { borderColor: palette.danger, backgroundColor: palette.dangerSoft }]}>
                    <Text variant="caption" style={{ color: palette.danger }}>
                      {t("Giving.mine.void")}
                    </Text>
                  </View>
                )}
              </View>
              <PlaceLink slug={row.institutionSlug} name={inLocale(language, row.institutionName, row.institutionNameSi, row.institutionNameTa)} />
              <Text variant="muted">
                {row.receiptNo} · {dates.full(colomboParts(row.donatedAt).date)}
              </Text>
              <View style={styles.action}>
                <Button
                  label={t("Giving.mine.receipt")}
                  variant="secondary"
                  icon="forward"
                  onPress={() => router.push({ pathname: "/receipts/[id]", params: { id: row.publicId } })}
                />
              </View>
            </View>
          </Card>
        ))
      )}
    </View>
  );
}

function Pledges({ refreshKey }: { refreshKey: number }) {
  const { t, language } = useI18n();
  const api = useGivingApi();
  const dates = useDates();
  const palette = usePalette();
  const { can } = usePermissions();
  const unitName = useLookupName();
  const [rows, setRows] = useState<MyPledge[] | null>(null);
  const [lookups, setLookups] = useState<NeedLookups>({ categories: [], units: [] });
  const [failure, setFailure] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    const result = await api.listMyPledges();
    if (result.ok) {
      setFailure(null);
      setRows(result.value);
    } else setFailure(t(givingErrorKey(result.failure)));
  }, [api, t]);

  useEffect(() => {
    // Loading the donor's pledges is what this view is for; refreshKey asks again.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load, refreshKey]);

  useEffect(() => {
    void api.getNeedLookups().then((result) => result.ok && setLookups(result.value));
  }, [api]);

  async function cancel(row: MyPledge) {
    setBusy(row.publicId);
    setNotice(null);
    setFailure(null);
    const result = await api.cancelMyPledge(row.publicId);
    setBusy(null);
    if (!result.ok) return setFailure(t(givingErrorKey(result.failure)));
    setNotice(t("Giving.myPledges.cancelled"));
    void load();
  }

  return (
    <View style={styles.section}>
      <SectionTitle>{t("Giving.myPledges.title")}</SectionTitle>
      {notice && (
        <View style={[styles.notice, { backgroundColor: palette.successSoft, borderLeftColor: palette.success }]}>
          <Icon name="check" size={18} color={palette.success} />
          <Text accessibilityLiveRegion="polite" variant="label" style={styles.grow}>
            {notice}
          </Text>
        </View>
      )}
      {rows && <FormError message={failure} />}
      {failure && !rows ? (
        <Failed message={failure} onRetry={() => void load()} />
      ) : !rows ? (
        <Loading />
      ) : rows.length === 0 ? (
        <>
          <Text variant="muted">{t("Giving.myPledges.none")}</Text>
          <View style={styles.action}>
            <Button label={t("Giving.myPledges.seeBoard")} variant="secondary" icon="give" onPress={() => router.push("/needs")} />
          </View>
        </>
      ) : (
        rows.map((row) => {
          const unit = unitName(lookups.units, row.unit);
          return (
            <Card key={row.publicId}>
              <View style={styles.card} testID={`pledge-${row.publicId}`}>
                <View style={styles.titleRow}>
                  <Text variant="heading" style={styles.grow}>
                    {row.needTitle}
                  </Text>
                  <Text variant="label" style={{ color: palette.muted }}>
                    {t(`Giving.myPledges.status.${row.status}`)}
                  </Text>
                </View>
                <PlaceLink slug={row.institutionSlug} name={inLocale(language, row.institutionName, row.institutionNameSi, row.institutionNameTa)} />
                <Text variant="muted">
                  {t("Giving.myPledges.promised", { count: formatQuantity(row.quantity), unit })}
                  {row.expectedDate ? ` · ${t("Giving.myPledges.expected", { date: dates.full(row.expectedDate) })}` : ""}
                </Text>
                {row.status === "Delivered" && row.receivedQuantity !== null && (
                  <Text>{t("Giving.myPledges.came", { count: formatQuantity(row.receivedQuantity), unit })}</Text>
                )}
                {row.cancelReason && <Text variant="muted">{t("Giving.myPledges.reasonShown", { reason: row.cancelReason })}</Text>}
                {row.receiptPublicId && row.receiptNo && (
                  <View style={styles.action}>
                    <Button
                      label={t("Giving.myPledges.receipt")}
                      variant="secondary"
                      icon="forward"
                      onPress={() => router.push({ pathname: "/receipts/[id]", params: { id: row.receiptPublicId! } })}
                    />
                  </View>
                )}
                {row.status === "Pledged" && can("MYGIVING.DONATIONS.EDIT") && (
                  <Button label={t("Giving.myPledges.cancel")} variant="danger" busy={busy === row.publicId} onPress={() => void cancel(row)} />
                )}
              </View>
            </Card>
          );
        })
      )}
    </View>
  );
}

function PlaceLink({ slug, name }: { slug: string; name: string }) {
  const palette = usePalette();
  return (
    <Pressable accessibilityRole="link" onPress={() => router.push({ pathname: "/i/[slug]", params: { slug } })}>
      <Text variant="label" style={{ color: palette.brand }}>
        {name}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  section: { gap: spacing.sm },
  card: { gap: spacing.xs + 2 },
  voided: { opacity: 0.75 },
  titleRow: { flexDirection: "row", alignItems: "flex-start", gap: spacing.sm },
  grow: { flex: 1 },
  tag: { borderWidth: 1, borderRadius: radius.pill, paddingHorizontal: spacing.sm + 2, paddingVertical: 2 },
  action: { alignSelf: "flex-start", marginTop: spacing.xs },
  notice: { flexDirection: "row", alignItems: "center", gap: spacing.sm, borderLeftWidth: 4, borderRadius: radius.md, padding: spacing.sm + 4 },
});
