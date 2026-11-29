import { useCallback, useEffect, useState } from "react";
import { Linking, Modal, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { usePermissions } from "@/auth/permission-provider";
import { useSession } from "@/auth/session-provider";
import { inLocale } from "@/bookings/names";
import { useDates } from "@/bookings/use-dates";
import { EmptyState, Failed, Loading } from "@/components/bookings/states";
import { Button } from "@/components/button";
import { Icon } from "@/components/icon";
import { Card, FormError } from "@/components/screen";
import { Text } from "@/components/text";
import { TextField } from "@/components/text-field";
import { useI18n } from "@/i18n/i18n-provider";
import { useServiceApi } from "@/services/api";
import { serviceErrorKey } from "@/services/errors";
import { mayOpenSchedule, SCHEDULE_EDIT } from "@/services/schedule";
import { colomboParts } from "@/services/time";
import type { ScheduleItem } from "@/services/types";
import { radius, spacing } from "@/theme/colors";
import { usePalette } from "@/theme/use-theme";

const MAX_REASON = 300;

type Props = {
  /** Changes when the leader pulls to refresh. */
  refreshKey?: number;
  onSettled?: () => void;
};

/**
 * A religious leader's own schedule (Phase E, promise 4), as on the web: the services they are
 * assigned to that are still to come, soonest first, and their answer to each. Accepting is one
 * tap; declining asks for an optional reason, frees their time and tells the institution (V6).
 */
export function ScheduleView({ refreshKey = 0, onSettled }: Props) {
  const { t } = useI18n();
  const session = useSession();
  const { can } = usePermissions();

  if (!mayOpenSchedule(session, can)) return <EmptyState message={t("Services.errors.not_a_leader")} />;
  return <Schedule refreshKey={refreshKey} onSettled={onSettled} canAnswer={can(SCHEDULE_EDIT)} />;
}

function Schedule({ refreshKey, onSettled, canAnswer }: Required<Pick<Props, "refreshKey">> & Pick<Props, "onSettled"> & { canAnswer: boolean }) {
  const { t } = useI18n();
  const api = useServiceApi();
  const palette = usePalette();
  const [items, setItems] = useState<ScheduleItem[] | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [declining, setDeclining] = useState<ScheduleItem | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);

  const load = useCallback(async () => {
    const result = await api.getSchedule();
    if (result.ok) {
      setFailure(null);
      setItems(result.value);
    } else setFailure(t(serviceErrorKey(result.failure)));
    onSettled?.();
    // A new onSettled callback on its own must not fetch again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [api, t]);

  useEffect(() => {
    // Loading the schedule is what this view is for; refreshKey asks again.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load, refreshKey]);

  async function accept(item: ScheduleItem) {
    setBusy(item.appointmentNo);
    setNotice(null);
    const result = await api.respond(item.appointmentNo, true, null);
    setBusy(null);
    setNotice(
      result.ok
        ? { ok: true, text: t("Services.schedule.acceptedToast", { appointmentNo: item.appointmentNo }) }
        : { ok: false, text: t(serviceErrorKey(result.failure)) },
    );
    void load();
  }

  if (failure && !items) return <Failed message={failure} onRetry={() => void load()} />;
  if (!items) return <Loading />;

  return (
    <>
      {notice && (
        <View
          style={[
            styles.notice,
            notice.ok
              ? { backgroundColor: palette.successSoft, borderLeftColor: palette.success }
              : { backgroundColor: palette.dangerSoft, borderLeftColor: palette.danger },
          ]}
        >
          <Icon name={notice.ok ? "check" : "info"} size={18} color={notice.ok ? palette.success : palette.danger} />
          <Text accessibilityLiveRegion="polite" variant="label" style={styles.grow}>
            {notice.text}
          </Text>
        </View>
      )}

      {items.length === 0 ? (
        <EmptyState message={t("Services.schedule.none")} />
      ) : (
        items.map((item) => (
          <ScheduleCard
            key={item.appointmentNo}
            item={item}
            canAnswer={canAnswer}
            busy={busy === item.appointmentNo}
            onAccept={() => void accept(item)}
            onDecline={() => {
              setNotice(null);
              setDeclining(item);
            }}
          />
        ))
      )}

      {declining && (
        <DeclineSheet
          item={declining}
          onClose={() => setDeclining(null)}
          onDeclined={() => {
            setNotice({ ok: true, text: t("Services.schedule.declinedToast", { appointmentNo: declining.appointmentNo }) });
            setDeclining(null);
            void load();
          }}
        />
      )}
    </>
  );
}

function ScheduleCard({
  item,
  canAnswer,
  busy,
  onAccept,
  onDecline,
}: {
  item: ScheduleItem;
  canAnswer: boolean;
  busy: boolean;
  onAccept: () => void;
  onDecline: () => void;
}) {
  const { t, language } = useI18n();
  const dates = useDates();
  const palette = usePalette();
  const start = colomboParts(item.startsAt);
  const end = colomboParts(item.endsAt);
  const accepted = item.response === "Accepted";

  return (
    <Card rim={!accepted}>
      <View style={styles.card} testID={`schedule-${item.appointmentNo}`}>
        <View style={styles.titleRow}>
          <Text variant="heading" style={styles.grow}>
            {inLocale(language, item.serviceName, item.serviceNameSi, item.serviceNameTa)}
          </Text>
          <View
            style={[
              styles.badge,
              accepted ? { backgroundColor: palette.primary, borderColor: palette.primary } : { backgroundColor: palette.subtle, borderColor: palette.accent },
            ]}
          >
            <Text variant="caption" style={{ color: accepted ? palette.onPrimary : palette.fg }}>
              {t(`Services.schedule.response.${item.response}`)}
            </Text>
          </View>
        </View>
        <Text variant="label" style={{ color: palette.brand }}>
          {dates.full(start.date)} · {start.time}–{end.time}
        </Text>
        <Text variant="muted">
          {item.locationMode === "AtDonorPlace" ? t("Services.schedule.atDonor", { address: item.address ?? "" }) : t("Services.schedule.atInstitution")}
        </Text>
        <View style={styles.donor}>
          <Text>{item.donorName} · </Text>
          <Pressable accessibilityRole="link" onPress={() => void Linking.openURL(`tel:${item.donorPhone}`).catch(() => {})} hitSlop={8}>
            <Text variant="label" style={{ color: palette.brand }}>
              {item.donorPhone}
            </Text>
          </Pressable>
        </View>
        {item.occasion && <Text variant="voice">{item.occasion}</Text>}
        {canAnswer && (
          <View style={styles.actions}>
            {!accepted && <Button label={t("Services.schedule.accept")} icon="check" busy={busy} onPress={onAccept} />}
            <Button label={t("Services.schedule.decline")} variant="danger" onPress={onDecline} />
          </View>
        )}
      </View>
    </Card>
  );
}

function DeclineSheet({ item, onClose, onDeclined }: { item: ScheduleItem; onClose: () => void; onDeclined: () => void }) {
  const { t } = useI18n();
  const api = useServiceApi();
  const palette = usePalette();
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  async function submit() {
    setBusy(true);
    setFailure(null);
    const result = await api.respond(item.appointmentNo, false, reason.trim() || null);
    setBusy(false);
    if (result.ok) onDeclined();
    else setFailure(t(serviceErrorKey(result.failure)));
  }

  return (
    <Modal visible animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <SafeAreaView edges={["top", "bottom"]} style={[styles.fill, { backgroundColor: palette.canvas }]}>
        <ScrollView contentContainerStyle={styles.sheet} keyboardShouldPersistTaps="handled">
          <Text variant="title" accessibilityRole="header">
            {t("Services.schedule.declineSheet.title")}
          </Text>
          <Text variant="muted">{t("Services.schedule.declineSheet.description", { appointmentNo: item.appointmentNo })}</Text>
          <TextField
            testID="decline-reason"
            label={t("Services.schedule.declineSheet.reason")}
            help={t("Services.schedule.declineSheet.reasonHint")}
            value={reason}
            onChangeText={setReason}
            maxLength={MAX_REASON}
            multiline
          />
          <FormError message={failure} />
          <Button label={t("Services.schedule.declineSheet.confirm")} variant="danger" busy={busy} onPress={() => void submit()} />
          <Button label={t("Services.schedule.declineSheet.keep")} variant="secondary" onPress={onClose} />
        </ScrollView>
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1 },
  fill: { flex: 1 },
  card: { gap: spacing.sm },
  titleRow: { flexDirection: "row", alignItems: "flex-start", gap: spacing.sm },
  badge: { borderWidth: 1, borderRadius: radius.pill, paddingHorizontal: spacing.sm + 2, paddingVertical: 2 },
  donor: { flexDirection: "row", flexWrap: "wrap", alignItems: "center" },
  actions: { gap: spacing.sm, marginTop: spacing.xs },
  notice: { flexDirection: "row", alignItems: "center", gap: spacing.sm, borderLeftWidth: 4, borderRadius: radius.md, padding: spacing.sm + 4 },
  sheet: { padding: spacing.md, gap: spacing.md },
});
