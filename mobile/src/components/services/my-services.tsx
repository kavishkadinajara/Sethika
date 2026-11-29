import { router, useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { Modal, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { useSession } from "@/auth/session-provider";
import { inLocale } from "@/bookings/names";
import { LedgerLine } from "@/components/bookings/ledger-line";
import { Failed } from "@/components/bookings/states";
import { Button } from "@/components/button";
import { Icon } from "@/components/icon";
import { Card, FormError, SectionTitle } from "@/components/screen";
import { Text } from "@/components/text";
import { TextField } from "@/components/text-field";
import { useI18n } from "@/i18n/i18n-provider";
import { useServiceApi } from "@/services/api";
import { serviceErrorKey } from "@/services/errors";
import { splitAppointments, type ShownAppointment } from "@/services/time";
import type { AppointmentStatus, DonorAppointment } from "@/services/types";
import { radius, spacing, type Palette } from "@/theme/colors";
import { usePalette } from "@/theme/use-theme";

const MAX_REASON = 300;

type Shown = ShownAppointment<DonorAppointment>;

type Props = {
  /** Changes when the donor pulls to refresh: the list is fetched again. */
  refreshKey?: number;
};

/**
 * The donor's religious-service requests (Phase E, 8.9) under their bookings: what is coming,
 * soonest first, and what has been. Quiet for a donor who never asked for one. Cancelling is
 * offered only while the API says the donor may still do it (`canCancel`, V13).
 */
export function MyServices({ refreshKey = 0 }: Props) {
  const session = useSession();
  if (session.status !== "authenticated" || session.activeInstitution) return null;
  return <ServiceList refreshKey={refreshKey} />;
}

function ServiceList({ refreshKey }: Required<Props>) {
  const { t } = useI18n();
  const api = useServiceApi();
  const palette = usePalette();
  const [appointments, setAppointments] = useState<DonorAppointment[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [cancelling, setCancelling] = useState<Shown | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    setFailed(false);
    const result = await api.listMine();
    if (result.ok) setAppointments(result.value);
    else setFailed(true);
  }, [api]);

  // Every time the tab is shown (a request just made on an institution's page belongs here), and on a pull.
  useFocusEffect(
    useCallback(() => {
      void load();
      // refreshKey is not read here; a change to it is what asks again.
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [load, refreshKey]),
  );

  if (failed) return <Failed message={t("Services.mine.loadFailed")} onRetry={() => void load()} />;
  if (appointments === null || appointments.length === 0) return null;

  const { upcoming, past } = splitAppointments(appointments);

  return (
    <View style={styles.block}>
      <Text variant="title" accessibilityRole="header">
        {t("Services.mine.title")}
      </Text>
      <Text variant="muted">{t("Services.mine.intro")}</Text>
      {notice && (
        <View style={[styles.notice, { backgroundColor: palette.successSoft, borderLeftColor: palette.success }]}>
          <Icon name="check" size={18} color={palette.success} />
          <Text accessibilityLiveRegion="polite" variant="label" style={styles.grow}>
            {notice}
          </Text>
        </View>
      )}
      <Section title={t("Services.mine.upcoming")} empty={t("Services.mine.noneUpcoming")} items={upcoming} onCancel={setCancelling} rim />
      {past.length > 0 && <Section title={t("Services.mine.past")} items={past} onCancel={setCancelling} />}

      {cancelling && (
        <CancelSheet
          appointment={cancelling}
          onClose={() => setCancelling(null)}
          onCancelled={() => {
            setNotice(t("Services.mine.cancelSheet.done", { appointmentNo: cancelling.appointmentNo }));
            setCancelling(null);
            void load();
          }}
        />
      )}
    </View>
  );
}

function Section({ title, empty, items, onCancel, rim = false }: { title: string; empty?: string; items: Shown[]; onCancel: (a: Shown) => void; rim?: boolean }) {
  return (
    <View style={styles.section}>
      <SectionTitle>{title}</SectionTitle>
      {items.length === 0 ? (
        <Text variant="muted">{empty}</Text>
      ) : (
        <Card rim={rim}>
          {items.map((item, index) => (
            <ServiceLine key={item.appointmentNo} item={item} ruled={index > 0} onCancel={() => onCancel(item)} />
          ))}
        </Card>
      )}
    </View>
  );
}

function ServiceLine({ item, ruled, onCancel }: { item: Shown; ruled: boolean; onCancel: () => void }) {
  const { t, language } = useI18n();
  const palette = usePalette();
  const live = item.status === "Requested" || item.status === "Approved";

  return (
    <View testID={`appointment-${item.appointmentNo}`} style={[styles.line, ruled && { borderTopWidth: 1, borderTopColor: palette.hairline }]}>
      <LedgerLine date={item.date} time={item.startTime} quiet={!live}>
        <Text variant="label">
          {inLocale(language, item.serviceName, item.serviceNameSi, item.serviceNameTa)} · {item.startTime}–{item.endTime}
        </Text>
        <Pressable accessibilityRole="link" onPress={() => router.push({ pathname: "/i/[slug]", params: { slug: item.institution } })}>
          <Text variant="label" style={{ color: palette.brand }}>
            {inLocale(language, item.institutionName, item.institutionNameSi, item.institutionNameTa)}
          </Text>
        </Pressable>
        <View style={styles.status}>
          <ServiceStatusBadge status={item.status} />
        </View>
      </LedgerLine>

      <Text variant="muted">
        {live && item.away >= 0 && item.away <= 7 ? `${t("Services.mine.when", { days: item.away })} · ` : ""}
        {item.locationMode === "AtDonorPlace" ? t("Services.mine.atHome") : t("Services.mine.atInstitution")} · {item.appointmentNo}
      </Text>
      {item.address && <Text>{item.address}</Text>}
      {item.occasion && <Text variant="voice">{item.occasion}</Text>}
      {item.status === "Rejected" && item.rejectReason && (
        <View style={[styles.reason, { backgroundColor: palette.dangerSoft }]}>
          <Text>{t("Services.mine.rejectedBecause", { reason: item.rejectReason })}</Text>
        </View>
      )}
      {item.status === "Cancelled" && item.cancelReason && (
        <View style={[styles.reason, { backgroundColor: palette.subtle }]}>
          <Text>{t("Services.mine.cancelledBecause", { reason: item.cancelReason })}</Text>
        </View>
      )}
      {item.status === "Requested" && <Text variant="muted">{t("Services.mine.waiting")}</Text>}
      {item.canCancel && <Button label={t("Services.mine.cancel")} variant="danger" onPress={onCancel} />}
    </View>
  );
}

function tone(status: AppointmentStatus, palette: Palette): { background: string; border: string; text: string } {
  switch (status) {
    case "Approved":
      return { background: palette.primary, border: palette.primary, text: palette.onPrimary };
    case "Requested":
      return { background: palette.subtle, border: palette.accent, text: palette.fg };
    case "Rejected":
      return { background: palette.dangerSoft, border: palette.danger, text: palette.fg };
    case "Completed":
      return { background: palette.successSoft, border: palette.success, text: palette.fg };
    default:
      return { background: palette.subtle, border: palette.hairline, text: palette.muted };
  }
}

/** An appointment's status in words; the colour only repeats what the words say. */
function ServiceStatusBadge({ status }: { status: AppointmentStatus }) {
  const { t } = useI18n();
  const palette = usePalette();
  const colours = tone(status, palette);
  return (
    <View style={[styles.badge, { backgroundColor: colours.background, borderColor: colours.border }]}>
      <Text variant="caption" style={{ color: colours.text }}>
        {t(`Services.status.${status}`)}
      </Text>
    </View>
  );
}

function CancelSheet({ appointment, onClose, onCancelled }: { appointment: Shown; onClose: () => void; onCancelled: () => void }) {
  const { t } = useI18n();
  const api = useServiceApi();
  const palette = usePalette();
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  async function submit() {
    setBusy(true);
    setFailure(null);
    const result = await api.cancelMine(appointment.appointmentNo, reason.trim() || null);
    setBusy(false);
    if (result.ok) onCancelled();
    else setFailure(t(serviceErrorKey(result.failure)));
  }

  return (
    <Modal visible animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <SafeAreaView edges={["top", "bottom"]} style={[styles.fill, { backgroundColor: palette.canvas }]}>
        <ScrollView contentContainerStyle={styles.sheet} keyboardShouldPersistTaps="handled">
          <Text variant="title" accessibilityRole="header">
            {t("Services.mine.cancelSheet.title")}
          </Text>
          <Text variant="muted">{t("Services.mine.cancelSheet.description", { appointmentNo: appointment.appointmentNo })}</Text>
          <TextField
            testID="cancel-reason"
            label={t("Services.mine.cancelSheet.reason")}
            help={t("Services.mine.cancelSheet.reasonHint")}
            value={reason}
            onChangeText={setReason}
            maxLength={MAX_REASON}
            multiline
          />
          <FormError message={failure} />
          <Button label={t("Services.mine.cancelSheet.confirm")} variant="danger" busy={busy} onPress={() => void submit()} />
          <Button label={t("Services.mine.cancelSheet.keep")} variant="secondary" onPress={onClose} />
        </ScrollView>
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  block: { gap: spacing.md, marginTop: spacing.lg },
  section: { gap: spacing.sm },
  grow: { flex: 1 },
  fill: { flex: 1 },
  line: { gap: spacing.xs, paddingVertical: spacing.sm },
  status: { alignSelf: "flex-start", marginTop: 2 },
  reason: { borderRadius: radius.md, paddingHorizontal: spacing.sm + 4, paddingVertical: spacing.sm },
  badge: { borderWidth: 1, borderRadius: radius.pill, paddingHorizontal: spacing.sm + 2, paddingVertical: 2 },
  notice: { flexDirection: "row", alignItems: "center", gap: spacing.sm, borderLeftWidth: 4, borderRadius: radius.md, padding: spacing.sm + 4 },
  sheet: { padding: spacing.md, gap: spacing.md },
});
