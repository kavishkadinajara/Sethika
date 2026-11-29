import { useFocusEffect } from "expo-router";
import { useCallback, useRef, useState, type ReactNode } from "react";
import { Linking, Pressable, StyleSheet, View } from "react-native";

import { usePermissions } from "@/auth/permission-provider";
import { useSession } from "@/auth/session-provider";
import { useBookingApi, type BookingApi, type BookingResult } from "@/bookings/api";
import { addDays, colomboTime } from "@/bookings/calendar";
import type { BookingFailure } from "@/bookings/errors";
import { inLocale } from "@/bookings/names";
import {
  CALENDAR_APPROVE,
  CALENDAR_REJECT,
  countRequests,
  failureKey,
  institutionSentence,
  mayOpenToday,
  mayServe,
  movedOn,
  todayMeals,
  WAITING_DAYS,
  waitingRequests,
  type TodayMeal,
  type WaitingRequest,
} from "@/bookings/today";
import type { CalendarBooking, SlotDay, TodaysTable } from "@/bookings/types";
import { useDates } from "@/bookings/use-dates";
import { Bowl } from "@/components/bookings/bowl";
import { DayHeader } from "@/components/bookings/day-header";
import { StatusBadge } from "@/components/bookings/my-bookings";
import { EmptyState, Failed, Loading } from "@/components/bookings/states";
import { Button } from "@/components/button";
import { Icon } from "@/components/icon";
import { Card, FormError } from "@/components/screen";
import { Text } from "@/components/text";
import { TextField } from "@/components/text-field";
import { useI18n } from "@/i18n/i18n-provider";
import { radius, spacing } from "@/theme/colors";
import { usePalette } from "@/theme/use-theme";

type Props = {
  /** Changing it reads the day again (pull to refresh). */
  refreshKey?: number;
  /** Called when a read ends, so the pull's spinner can stop. */
  onSettled?: () => void;
};

/** `requests` holds the coming weeks' slot-days with requests, to answer them (F83); null when not read. */
type Day = { table: TodaysTable; days: SlotDay[]; waiting: number | null; requests: SlotDay[] | null };

/** booking.Bookings.RejectReason's length. */
const MAX_REASON = 300;

/**
 * The institution's Day Ledger on a phone (F23): the sentence, then each meal as a bowl with its
 * sponsors, and Served on a confirmed booking (F24); then the requests waiting for an answer, to
 * accept or turn down with a reason (F83). The tab is hidden from anyone it is not for,
 * but a link can still land here, so it asks again. The API's check is the security.
 */
export function TodayView({ refreshKey = 0, onSettled }: Props) {
  const { t } = useI18n();
  const session = useSession();
  const { ready, can } = usePermissions();

  if (session.status === "authenticated" && !ready) return <Loading />;
  if (!mayOpenToday(session, can)) return <Text>{t("Booking.gate.notAllowed")}</Text>;

  return <Ledger refreshKey={refreshKey} onSettled={onSettled} />;
}

/** The server's date decides the day, because the phone's clock may be wrong. */
async function readDay(api: BookingApi, answers: boolean): Promise<BookingResult<Day>> {
  const table = await api.getToday();
  if (!table.ok) return table;

  const date = table.value.date;
  const [day, asked] = await Promise.all([
    api.getCalendar(date, date),
    answers ? api.getCalendar(date, addDays(date, WAITING_DAYS - 1), "Requested") : null,
  ]);
  if (!day.ok) return day;

  // The count is only part of a sentence: without it the day is still worth showing.
  const requests = asked?.ok ? asked.value : null;
  return { ok: true, value: { table: table.value, days: day.value, waiting: requests ? countRequests(requests) : null, requests } };
}

function Ledger({ refreshKey, onSettled }: Required<Pick<Props, "refreshKey">> & Pick<Props, "onSettled">) {
  const { t, language } = useI18n();
  const api = useBookingApi();
  const session = useSession();
  const { can } = usePermissions();
  const palette = usePalette();
  const answers = can(CALENDAR_APPROVE) || can(CALENDAR_REJECT);

  const [day, setDay] = useState<Day | null>(null);
  const [failure, setFailure] = useState<BookingFailure | null>(null);
  const [confirming, setConfirming] = useState<string | null>(null);
  const [serving, setServing] = useState(false);
  const [refused, setRefused] = useState<{ bookingNo: string; message: string } | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const latest = useRef(0);

  const load = useCallback(async () => {
    const mine = ++latest.current;
    const result = await readDay(api, answers);
    // A slower, older read must not paint over a newer one, or undo a booking just served.
    if (mine !== latest.current) return;
    if (result.ok) {
      setDay(result.value);
      setFailure(null);
    } else {
      setFailure(result.failure);
    }
    onSettled?.();
    // A new onSettled callback on its own must not fetch again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [api, answers]);

  // Every time the tab is shown, so a day left open overnight turns over, and on a pull.
  useFocusEffect(
    useCallback(() => {
      void load();
      // refreshKey is not read here; a change to it is what asks again.
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [load, refreshKey]),
  );

  async function serve(booking: CalendarBooking) {
    setServing(true);
    setRefused(null);
    setNotice(null);

    const result = await api.markServed(booking.bookingNo);
    if (result.ok) {
      setConfirming(null);
      setNotice(t("Calendar.booking.served", { bookingNo: booking.bookingNo }));
      await load();
    } else {
      setRefused({ bookingNo: booking.bookingNo, message: t(failureKey(result.failure)) });
      if (movedOn(result.failure)) {
        setConfirming(null);
        await load();
      }
    }
    setServing(false);
  }

  /** Accepts a request, or turns it down with the reason the donor reads. */
  async function decide(booking: CalendarBooking, decision: "approve" | "reject", reason = "") {
    setServing(true);
    setRefused(null);
    setNotice(null);

    const result = decision === "approve" ? await api.approve(booking.bookingNo) : await api.reject(booking.bookingNo, reason);
    if (result.ok) {
      setConfirming(null);
      setNotice(t(`Calendar.booking.done.${decision}`, { bookingNo: booking.bookingNo }));
      await load();
    } else {
      setRefused({ bookingNo: booking.bookingNo, message: t(failureKey(result.failure)) });
      if (movedOn(result.failure)) {
        setConfirming(null);
        await load();
      }
    }
    setServing(false);
  }

  if (day === null) {
    if (failure) return <Failed message={t(failureKey(failure))} onRetry={() => void load()} />;
    return <Loading />;
  }

  const name =
    session.status === "authenticated"
      ? session.institutions.find((institution) => institution.slug === session.activeInstitution)?.name
      : undefined;
  const sentence = institutionSentence({ table: day.table, waiting: day.waiting, language, now: colomboTime() });
  const meals = todayMeals(day.table, day.days);

  return (
    <>
      <DayHeader lead={name} date={day.table.date} sentence={t(sentence.key, sentence.values)} />

      {failure && <Text variant="muted">{t("Dashboard.panels.stale")}</Text>}

      {notice && (
        <View style={[styles.notice, { backgroundColor: palette.successSoft, borderLeftColor: palette.success }]}>
          <Icon name="check" size={18} color={palette.success} />
          <Text accessibilityLiveRegion="polite" variant="label" style={styles.grow}>
            {notice}
          </Text>
        </View>
      )}

      {meals.length === 0 ? (
        <EmptyState message={t("Shell.today.none")} />
      ) : (
        meals.map((meal) => (
          <Meal key={meal.mealSlot} meal={meal}>
            {meal.sponsors.map((booking) => (
              <Sponsor
                key={booking.bookingNo}
                booking={booking}
                offerServed={mayServe(booking, can)}
                confirming={confirming === booking.bookingNo}
                serving={serving}
                refusal={refused?.bookingNo === booking.bookingNo ? refused.message : null}
                onAsk={() => {
                  setRefused(null);
                  setConfirming(booking.bookingNo);
                }}
                onBack={() => setConfirming(null)}
                onConfirm={() => void serve(booking)}
              />
            ))}
          </Meal>
        ))
      )}

      {day.requests && (
        <Requests
          requests={waitingRequests(day.requests)}
          canApprove={can(CALENDAR_APPROVE)}
          canReject={can(CALENDAR_REJECT)}
          rejecting={confirming}
          busy={serving}
          refused={refused}
          onReject={(bookingNo) => {
            setRefused(null);
            setConfirming(bookingNo);
          }}
          onBack={() => setConfirming(null)}
          onDecide={(booking, decision, reason) => void decide(booking, decision, reason)}
        />
      )}
    </>
  );
}

type Answer = "approve" | "reject";

/** The requests waiting for an answer, soonest first (F83). Quiet when there are none. */
function Requests({
  requests,
  canApprove,
  canReject,
  rejecting,
  busy,
  refused,
  onReject,
  onBack,
  onDecide,
}: {
  requests: WaitingRequest[];
  canApprove: boolean;
  canReject: boolean;
  rejecting: string | null;
  busy: boolean;
  refused: { bookingNo: string; message: string } | null;
  onReject: (bookingNo: string) => void;
  onBack: () => void;
  onDecide: (booking: CalendarBooking, decision: Answer, reason?: string) => void;
}) {
  const { t } = useI18n();
  if (requests.length === 0) return null;

  return (
    <View style={styles.requests}>
      <Text variant="title" accessibilityRole="header">
        {t("Dashboard.panels.waiting")}
      </Text>
      <Card rim>
        {requests.map((request, index) => (
          <RequestLine
            key={request.booking.bookingNo}
            request={request}
            ruled={index > 0}
            canApprove={canApprove}
            canReject={canReject}
            rejecting={rejecting === request.booking.bookingNo}
            busy={busy}
            refusal={refused?.bookingNo === request.booking.bookingNo ? refused.message : null}
            onReject={() => onReject(request.booking.bookingNo)}
            onBack={onBack}
            onDecide={(decision, reason) => onDecide(request.booking, decision, reason)}
          />
        ))}
      </Card>
    </View>
  );
}

function RequestLine({
  request,
  ruled,
  canApprove,
  canReject,
  rejecting,
  busy,
  refusal,
  onReject,
  onBack,
  onDecide,
}: {
  request: WaitingRequest;
  ruled: boolean;
  canApprove: boolean;
  canReject: boolean;
  rejecting: boolean;
  busy: boolean;
  refusal: string | null;
  onReject: () => void;
  onBack: () => void;
  onDecide: (decision: Answer, reason?: string) => void;
}) {
  const { t, language } = useI18n();
  const dates = useDates();
  const palette = usePalette();
  const [reason, setReason] = useState("");
  const [missing, setMissing] = useState(false);
  const { booking } = request;

  return (
    <View testID={`request-${booking.bookingNo}`} style={[styles.request, ruled && { borderTopWidth: 1, borderTopColor: palette.hairline }]}>
      <Text variant="label" style={{ color: palette.brand }}>
        {dates.full(request.date)} · {request.startTime} · {inLocale(language, request.slot.slotName, request.slot.slotNameSi, request.slot.slotNameTa)}
      </Text>
      <Text variant="label">{booking.donorName}</Text>
      <Text variant="muted">
        {t("MyBookings.people", { count: booking.headcount })} · {t(`Booking.fulfilment.${booking.fulfilmentMode}`)} · {booking.bookingNo}
      </Text>
      {booking.inMemoryOf && <Text variant="voice">{t("MyBookings.inMemoryOf", { name: booking.inMemoryOf })}</Text>}
      {booking.notes && (
        <View style={[styles.notes, { backgroundColor: palette.subtle }]}>
          <Text>{booking.notes}</Text>
        </View>
      )}

      {rejecting ? (
        <View style={styles.confirm}>
          <TextField
            testID={`reject-reason-${booking.bookingNo}`}
            label={t("Calendar.booking.rejectReason")}
            help={t("Calendar.booking.reasonHint")}
            error={missing ? t("Booking.errors.reason_required") : null}
            value={reason}
            onChangeText={(value) => {
              setReason(value);
              setMissing(false);
            }}
            maxLength={MAX_REASON}
            multiline
          />
          <Button
            label={t("Calendar.booking.reject")}
            variant="danger"
            busy={busy}
            onPress={() => {
              if (reason.trim() === "") return setMissing(true);
              onDecide("reject", reason.trim());
            }}
          />
          <Button label={t("Calendar.booking.back")} variant="secondary" disabled={busy} onPress={onBack} />
        </View>
      ) : (
        (canApprove || canReject) && (
          <View style={styles.confirm}>
            {canApprove && <Button label={t("Calendar.booking.approve")} icon="check" busy={busy} onPress={() => onDecide("approve")} />}
            {canReject && <Button label={t("Calendar.booking.reject")} variant="danger" disabled={busy} onPress={onReject} />}
          </View>
        )
      )}
      <FormError message={refusal} />
    </View>
  );
}

function stateLine(meal: TodayMeal, t: ReturnType<typeof useI18n>["t"]): string {
  if (meal.state === "Closed") return t("Shell.today.closed");
  const places = meal.state === "Full" ? t("Shell.today.full") : t("Shell.today.places", { booked: meal.bookedSponsors, max: meal.maxSponsors });
  return meal.requested > 0 ? `${places} · ${t("Shell.today.requested", { count: meal.requested })}` : places;
}

function Meal({ meal, children }: { meal: TodayMeal; children: ReactNode }) {
  const { t, language } = useI18n();
  const palette = usePalette();

  return (
    <Card>
      <View testID={`meal-${meal.mealSlot}`} style={styles.meal}>
        <Bowl
          fill={meal.maxSponsors ? meal.bookedSponsors / meal.maxSponsors : 0}
          color={meal.state === "Closed" ? palette.line : palette.brand}
          scale={1.6}
        />
        <View style={styles.grow}>
          <Text variant="label">
            {meal.startTime} · {inLocale(language, meal.name, meal.nameSi, meal.nameTa)}
          </Text>
          <Text variant="muted">{stateLine(meal, t)}</Text>
        </View>
      </View>
      {meal.sponsors.length === 0 ? <Text variant="muted">{t("App.today.noSponsors")}</Text> : children}
    </Card>
  );
}

function Sponsor({
  booking,
  offerServed,
  confirming,
  serving,
  refusal,
  onAsk,
  onBack,
  onConfirm,
}: {
  booking: CalendarBooking;
  offerServed: boolean;
  confirming: boolean;
  serving: boolean;
  refusal: string | null;
  onAsk: () => void;
  onBack: () => void;
  onConfirm: () => void;
}) {
  const { t } = useI18n();
  const palette = usePalette();

  return (
    <View testID={`sponsor-${booking.bookingNo}`} style={[styles.sponsor, { borderTopColor: palette.hairline }]}>
      <View style={styles.sponsorHead}>
        <Text variant="label" style={styles.grow}>
          {booking.donorName}
        </Text>
        <StatusBadge status={booking.status} />
      </View>
      <Pressable
        accessibilityRole="link"
        accessibilityLabel={t("App.today.call", { name: booking.donorName })}
        onPress={() => void Linking.openURL(`tel:${booking.donorPhone}`).catch(() => {})}
        style={styles.phone}
      >
        <Text variant="label" style={{ color: palette.primary }}>
          {booking.donorPhone}
        </Text>
      </Pressable>
      <Text variant="muted">
        {t("MyBookings.people", { count: booking.headcount })} · {t(`Booking.fulfilment.${booking.fulfilmentMode}`)} · {booking.bookingNo}
      </Text>
      {booking.standing && (
        <Text variant="label" style={{ color: palette.brand }}>
          {t("Calendar.booking.standing")}
        </Text>
      )}
      {booking.inMemoryOf && <Text variant="voice">{t("MyBookings.inMemoryOf", { name: booking.inMemoryOf })}</Text>}
      {booking.notes && (
        <View style={[styles.notes, { backgroundColor: palette.subtle }]}>
          <Text>{booking.notes}</Text>
        </View>
      )}

      {offerServed &&
        (confirming ? (
          <View style={styles.confirm}>
            <Text>{t("App.today.confirm", { name: booking.donorName })}</Text>
            <Button label={t("App.today.confirmYes")} busy={serving} onPress={onConfirm} />
            <Button label={t("Calendar.booking.back")} variant="secondary" disabled={serving} onPress={onBack} />
          </View>
        ) : (
          <Button label={t("App.today.served")} variant="secondary" icon="check" disabled={serving} onPress={onAsk} />
        ))}
      <FormError message={refusal} />
    </View>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1 },
  notice: { flexDirection: "row", alignItems: "center", gap: spacing.sm, borderLeftWidth: 3, borderRadius: radius.sm, padding: spacing.sm + 4 },
  meal: { flexDirection: "row", alignItems: "center", gap: spacing.md },
  sponsor: { gap: spacing.xs, borderTopWidth: 1, paddingTop: spacing.sm + 4 },
  sponsorHead: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  phone: { alignSelf: "flex-start", minHeight: 44, justifyContent: "center" },
  notes: { borderRadius: radius.sm, padding: spacing.sm },
  confirm: { gap: spacing.sm, marginTop: spacing.xs },
  requests: { gap: spacing.sm, marginTop: spacing.md },
  request: { gap: spacing.xs, paddingVertical: spacing.sm },
});
