import { router } from "expo-router";
import { useCallback, useState } from "react";
import { Modal, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { useSession } from "@/auth/session-provider";
import { colomboToday, monthOf } from "@/bookings/calendar";
import { localName } from "@/bookings/names";
import type { PublicInstitution } from "@/bookings/types";
import { useDates } from "@/bookings/use-dates";
import { BowlCalendar } from "@/components/bookings/bowl-calendar";
import { Loading } from "@/components/bookings/states";
import { Button } from "@/components/button";
import { Icon } from "@/components/icon";
import { Card, FormError, SectionTitle } from "@/components/screen";
import { Text } from "@/components/text";
import { TextField } from "@/components/text-field";
import { useI18n } from "@/i18n/i18n-provider";
import { useServiceApi } from "@/services/api";
import { serviceErrorKey } from "@/services/errors";
import { endTime, FIRST_START, hoursAndMinutes, LAST_START, requestWindow, stepTime } from "@/services/time";
import type { Place, PublicServiceType } from "@/services/types";
import { bowl, radius, spacing } from "@/theme/colors";
import { usePalette } from "@/theme/use-theme";

// The columns' lengths in booking.ServiceAppointments.
const MAX_ADDRESS = 300;
const MAX_OCCASION = 200;
const MAX_NOTE = 500;

type Props = {
  institution: PublicInstitution;
  /** A service named by the route: the donor back from signing in to ask for it. */
  askFor?: string | null;
  /** The donor chose to sign in (or sign up) first; `service` is the one they were asking for. */
  onSignIn: (screen: "/sign-in" | "/sign-up", service: string) => void;
};

/** "3 hours", "1 hour 30 min", "45 min" in the screen's language. */
export function useDuration() {
  const { t } = useI18n();
  return useCallback(
    (durationMinutes: number): string => {
      const { hours, minutes } = hoursAndMinutes(durationMinutes);
      if (hours === 0) return t("Services.duration.minutes", { count: minutes });
      if (minutes === 0) return t("Services.duration.hours", { count: hours });
      return t("Services.duration.hoursMinutes", { hours, minutes });
    },
    [t],
  );
}

/**
 * The religious services an institution takes requests for (Phase E, promise 1), beside its meals
 * on its own page, as on the web. Quiet when it offers none. Asking opens the request sheet.
 */
export function ServicesOffered({ institution, askFor = null, onSignIn }: Props) {
  const { t, language } = useI18n();
  const duration = useDuration();
  const services = institution.services ?? [];
  const [asking, setAsking] = useState<PublicServiceType | null>(null);
  const [handled, setHandled] = useState<string | null>(null);

  // Back from signing in: the sheet opens again on the service the donor left it for.
  if (askFor && askFor !== handled) {
    setHandled(askFor);
    const service = services.find((s) => s.publicId === askFor);
    if (service) setAsking(service);
  }

  if (services.length === 0) return null;

  return (
    <View style={styles.section}>
      <SectionTitle>{t("Services.offered.title")}</SectionTitle>
      <Text variant="muted">{t("Services.offered.intro")}</Text>
      {services.map((service) => (
        <Card key={service.publicId}>
          <View style={styles.card} testID={`service-${service.publicId}`}>
            <Text variant="heading">{localName(language, service)}</Text>
            <Text>
              {t("Services.offered.about", { duration: duration(service.durationMinutes) })} · {t(`Services.offered.where.${service.locationMode}`)}
            </Text>
            <Text variant="muted">{t("Services.offered.advance", { min: service.minAdvanceDays })}</Text>
            {service.description && <Text variant="muted">{service.description}</Text>}
            <View style={styles.action}>
              <Button label={t("Services.offered.ask")} variant="secondary" icon="calendar" onPress={() => setAsking(service)} />
            </View>
          </View>
        </Card>
      ))}

      {asking && (
        <RequestSheet
          institution={institution}
          service={asking}
          onClose={() => setAsking(null)}
          onSignIn={(screen) => {
            const service = asking.publicId;
            setAsking(null);
            onSignIn(screen, service);
          }}
        />
      )}
    </View>
  );
}

type SheetProps = {
  institution: PublicInstitution;
  service: PublicServiceType;
  onClose: () => void;
  onSignIn: (screen: "/sign-in" | "/sign-up") => void;
};

/**
 * Asking for a religious service (Phase E, section 4, flow 1): a day inside the service's advance
 * window, a start time on the 15-minute grid (V11), where, and for what. Nothing is held yet: the
 * institution answers by assigning its leaders, and the donor is texted.
 */
function RequestSheet({ institution, service, onClose, onSignIn }: SheetProps) {
  const { t, language } = useI18n();
  const palette = usePalette();
  const session = useSession();
  const duration = useDuration();
  const [done, setDone] = useState<string | null>(null);

  return (
    <Modal visible animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <SafeAreaView edges={["top", "bottom"]} style={[styles.fill, { backgroundColor: palette.canvas }]}>
        <View style={[styles.handle, { backgroundColor: palette.hairline }]} />
        <View style={styles.header}>
          <View style={styles.grow}>
            <Text variant="title" accessibilityRole="header">
              {localName(language, service)}
            </Text>
            <Text variant="muted">
              {localName(language, institution)} · {duration(service.durationMinutes)}
            </Text>
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t("Common.close")}
            onPress={onClose}
            hitSlop={8}
            style={({ pressed }) => [styles.close, { backgroundColor: pressed ? palette.hairline : palette.subtle }]}
          >
            <Icon name="close" size={18} color={palette.fg} />
          </Pressable>
        </View>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          {done ? (
            <Done appointmentNo={done} onClose={onClose} />
          ) : session.status === "loading" ? (
            <Loading />
          ) : session.status !== "authenticated" ? (
            <View style={styles.block}>
              <Text>{t("Services.sheet.signInFirst")}</Text>
              <Button label={t("Discover.sheet.signIn")} onPress={() => onSignIn("/sign-in")} />
              <Button label={t("Discover.sheet.createAccount")} variant="secondary" onPress={() => onSignIn("/sign-up")} />
            </View>
          ) : session.activeInstitution ? (
            <Text>{t("Services.sheet.institutionSession")}</Text>
          ) : (
            <RequestForm institution={institution} service={service} onRequested={setDone} />
          )}
        </ScrollView>
      </SafeAreaView>
    </Modal>
  );
}

function RequestForm({ institution, service, onRequested }: Omit<SheetProps, "onClose" | "onSignIn"> & { onRequested: (no: string) => void }) {
  const { t, language } = useI18n();
  const api = useServiceApi();
  const dates = useDates();
  const palette = usePalette();

  const today = colomboToday();
  const span = requestWindow(today, service.minAdvanceDays, service.maxAdvanceDays);
  const places: Place[] = service.locationMode === "Either" ? ["AtInstitution", "AtDonorPlace"] : [service.locationMode];

  const [month, setMonth] = useState(monthOf(span.first));
  const [date, setDate] = useState<string | null>(null);
  const [inspected, setInspected] = useState<string | null>(null);
  const [time, setTime] = useState("09:00");
  const [place, setPlace] = useState<Place>(places[0]);
  const [address, setAddress] = useState("");
  const [occasion, setOccasion] = useState("");
  const [note, setNote] = useState("");
  const [dateError, setDateError] = useState(false);
  const [addressError, setAddressError] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  const open = (day: string) => day >= span.first && day <= span.last;

  async function submit() {
    setFailure(null);
    const missingDate = date === null;
    const missingAddress = place === "AtDonorPlace" && address.trim() === "";
    setDateError(missingDate);
    setAddressError(missingAddress);
    if (date === null || missingAddress) return;

    setBusy(true);
    const result = await api.request({
      serviceType: service.publicId,
      date,
      startTime: time,
      location: place,
      address: place === "AtDonorPlace" ? address.trim() : null,
      occasion: occasion.trim() || null,
      note: note.trim() || null,
    });
    setBusy(false);

    if (result.ok) return onRequested(result.value.appointmentNo);
    if (result.failure.status === 403 && result.failure.code === null) return setFailure(t("Services.sheet.notAllowed"));
    setFailure(t(serviceErrorKey(result.failure)));
  }

  return (
    <View style={styles.block}>
      <View style={styles.field}>
        <Text variant="label">{t("Services.sheet.date")}</Text>
        <Text variant="muted">{t("Services.sheet.dateHint")}</Text>
        <View style={[styles.band, { backgroundColor: palette.surface, borderColor: palette.hairline }]}>
          <BowlCalendar
            month={month}
            onMonthChange={setMonth}
            canGoBack={month > monthOf(span.first)}
            canGoForward={month < monthOf(span.last)}
            selected={date ?? inspected}
            onSelect={(day) => {
              setInspected(day);
              if (open(day)) {
                setDate(day);
                setDateError(false);
              }
            }}
            day={(day) =>
              open(day)
                ? { state: { kind: "open", fill: 0, placesLeft: null }, label: dates.full(day) }
                : { state: { kind: "closed", reason: day < span.first ? "too_soon" : "too_far" }, label: `${dates.full(day)}. ${t("Services.sheet.notOffered")}` }
            }
            today={today}
          />
        </View>
        {inspected && !open(inspected) && <Text variant="muted">{`${dates.full(inspected)}. ${t("Services.sheet.notOffered")}`}</Text>}
        {date && (
          <Text variant="label" accessibilityLiveRegion="polite">
            {dates.full(date)}
          </Text>
        )}
        {dateError && (
          <Text variant="error" accessibilityLiveRegion="polite">
            {t("Services.sheet.dateRequired")}
          </Text>
        )}
      </View>

      <View style={styles.field}>
        <Text variant="label">{t("Services.sheet.time")}</Text>
        <View style={styles.stepper}>
          <StepButton label={t("Services.sheet.earlier")} icon="minus" enabled={time > FIRST_START} onPress={() => setTime(stepTime(time, -1))} />
          <View style={[styles.time, { borderColor: palette.line, backgroundColor: palette.surface }]}>
            <Text variant="title" testID="service-time" style={styles.tabular}>
              {time}
            </Text>
          </View>
          <StepButton label={t("Services.sheet.later")} icon="plus" enabled={time < LAST_START} onPress={() => setTime(stepTime(time, 1))} />
        </View>
        <Text variant="muted">{t("Services.sheet.timeHint", { end: endTime(time, service.durationMinutes) })}</Text>
      </View>

      {places.length > 1 ? (
        <View style={styles.field} accessibilityRole="radiogroup" accessibilityLabel={t("Services.sheet.where")}>
          <Text variant="label">{t("Services.sheet.where")}</Text>
          {places.map((option) => {
            const checked = place === option;
            return (
              <Pressable
                key={option}
                accessibilityRole="radio"
                accessibilityState={{ checked }}
                onPress={() => setPlace(option)}
                style={[
                  styles.option,
                  { borderColor: checked ? palette.primary : palette.hairline, backgroundColor: checked ? palette.subtle : palette.surface, borderWidth: checked ? 2 : 1 },
                ]}
              >
                <View style={[styles.radio, { borderColor: checked ? palette.primary : palette.line }]}>
                  {checked && <View style={[styles.radioDot, { backgroundColor: palette.primary }]} />}
                </View>
                <Text variant="label" style={styles.grow}>
                  {option === "AtInstitution"
                    ? t("Services.sheet.atInstitution", { institution: localName(language, institution) })
                    : t("Services.sheet.atHome")}
                </Text>
              </Pressable>
            );
          })}
        </View>
      ) : (
        <Text variant="muted">{t(`Services.offered.where.${places[0]}`)}</Text>
      )}

      {place === "AtDonorPlace" && (
        <TextField
          testID="service-address"
          label={t("Services.sheet.address")}
          help={t("Services.sheet.addressHint")}
          error={addressError ? t("Services.sheet.addressRequired") : null}
          value={address}
          onChangeText={(value) => {
            setAddress(value);
            setAddressError(false);
          }}
          maxLength={MAX_ADDRESS}
          multiline
          autoComplete="street-address"
        />
      )}

      <TextField
        testID="service-occasion"
        label={t("Services.sheet.occasion")}
        help={t("Services.sheet.occasionHint")}
        value={occasion}
        onChangeText={setOccasion}
        maxLength={MAX_OCCASION}
      />
      <TextField
        testID="service-note"
        label={t("Services.sheet.note")}
        help={t("Services.sheet.noteHint")}
        value={note}
        onChangeText={setNote}
        maxLength={MAX_NOTE}
        multiline
      />

      <FormError message={failure} />
      <Text variant="muted">{t("Services.sheet.approvalNote")}</Text>
      <Button label={t("Services.sheet.submit")} busy={busy} onPress={() => void submit()} />
    </View>
  );
}

function StepButton({ label, icon, enabled, onPress }: { label: string; icon: "plus" | "minus"; enabled: boolean; onPress: () => void }) {
  const palette = usePalette();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !enabled }}
      disabled={!enabled}
      onPress={onPress}
      style={({ pressed }) => [styles.step, { backgroundColor: pressed ? palette.primaryStrong : palette.primary, opacity: enabled ? 1 : 0.35 }]}
    >
      <Icon name={icon} size={22} color={palette.onPrimary} />
    </Pressable>
  );
}

/** The request made: its number, and what happens next. */
function Done({ appointmentNo, onClose }: { appointmentNo: string; onClose: () => void }) {
  const { t } = useI18n();
  const palette = usePalette();
  return (
    <View style={[styles.block, styles.done]} accessibilityLiveRegion="polite">
      <View style={[styles.seal, { borderColor: palette.success, backgroundColor: palette.subtle }]}>
        <Icon name="check" size={40} color={palette.success} />
      </View>
      <Text variant="display" style={styles.centred}>
        {t("Services.sheet.done")}
      </Text>
      <Text variant="muted">{t("Services.sheet.appointmentNo")}</Text>
      <View style={[styles.number, { backgroundColor: palette.surface, borderColor: palette.line }]}>
        <Text variant="heading" selectable>
          {appointmentNo}
        </Text>
      </View>
      <Text style={styles.centred}>{t("Services.sheet.doneNext")}</Text>
      <View style={styles.actions}>
        <Button
          label={t("Services.sheet.seeMine")}
          onPress={() => {
            onClose();
            router.navigate("/bookings");
          }}
        />
        <Button label={t("Services.sheet.close")} variant="secondary" onPress={onClose} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: spacing.sm },
  card: { gap: spacing.sm },
  action: { alignSelf: "flex-start" },
  fill: { flex: 1 },
  grow: { flex: 1 },
  handle: { alignSelf: "center", width: 40, height: 5, borderRadius: 3, marginTop: spacing.sm },
  header: { flexDirection: "row", alignItems: "flex-start", gap: spacing.sm, padding: spacing.md, paddingBottom: spacing.sm },
  close: { width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center" },
  content: { padding: spacing.md, paddingTop: 0, paddingBottom: spacing.xxl, gap: spacing.md, flexGrow: 1 },
  block: { gap: spacing.md },
  field: { gap: spacing.xs },
  band: { marginHorizontal: -spacing.md, borderTopWidth: 1, borderBottomWidth: 1, paddingVertical: spacing.md },
  stepper: { flexDirection: "row", alignItems: "center", gap: spacing.md, marginTop: spacing.xs },
  step: { width: 52, height: 52, borderRadius: 26, alignItems: "center", justifyContent: "center" },
  time: { width: 96, minHeight: 52, borderWidth: 1, borderRadius: radius.md, alignItems: "center", justifyContent: "center" },
  tabular: { fontVariant: ["tabular-nums"] },
  option: { ...bowl, flexDirection: "row", alignItems: "center", gap: spacing.sm + 4, padding: spacing.md, minHeight: 56 },
  radio: { width: 22, height: 22, borderRadius: 11, borderWidth: 2, alignItems: "center", justifyContent: "center" },
  radioDot: { width: 10, height: 10, borderRadius: 5 },
  done: { alignItems: "center", paddingVertical: spacing.lg },
  seal: { width: 96, height: 96, borderRadius: 48, borderWidth: 2, alignItems: "center", justifyContent: "center", marginBottom: spacing.sm },
  number: { ...bowl, alignItems: "center", borderWidth: 1, borderStyle: "dashed", paddingHorizontal: spacing.xl, paddingVertical: spacing.md },
  centred: { textAlign: "center" },
  actions: { alignSelf: "stretch", gap: spacing.sm, marginTop: spacing.sm },
});
