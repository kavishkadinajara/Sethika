import { router } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { Modal, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { useSession } from "@/auth/session-provider";
import { inLocale, localName } from "@/bookings/names";
import { useDates } from "@/bookings/use-dates";
import { Loading } from "@/components/bookings/states";
import { Button } from "@/components/button";
import { Icon } from "@/components/icon";
import { Card, FormError, SectionTitle } from "@/components/screen";
import { Text } from "@/components/text";
import { TextField } from "@/components/text-field";
import { useGivingApi } from "@/giving/api";
import { givingErrorKey } from "@/giving/gift";
import { formatQuantity, needBar, needLeft, parseQuantity } from "@/giving/needs";
import type { LookupItem, NeedLookups, PublicNeed } from "@/giving/types";
import { useI18n } from "@/i18n/i18n-provider";
import { radius, spacing } from "@/theme/colors";
import { usePalette } from "@/theme/use-theme";

type Props = {
  slug: string;
  /** The donor chose to sign in (or sign up) first; `need` is the one they were pledging to. */
  onSignIn: (screen: "/sign-in" | "/sign-up", need: string) => void;
  /** A need named by the route: the donor back from signing in to pledge. */
  pledgeTo?: string | null;
};

/**
 * An institution's open needs on its own page (plan 09, M12), with "Pledge" on each (M13), as on
 * the web. Quiet when it has none: a page with no needs shows nothing rather than an empty heading.
 */
export function InstitutionNeeds({ slug, onSignIn, pledgeTo = null }: Props) {
  const { t } = useI18n();
  const api = useGivingApi();
  const [needs, setNeeds] = useState<PublicNeed[]>([]);
  const [lookups, setLookups] = useState<NeedLookups>({ categories: [], units: [] });
  const [pledging, setPledging] = useState<PublicNeed | null>(null);
  const [handled, setHandled] = useState<string | null>(null);
  const [thanks, setThanks] = useState(false);
  const lookupName = useLookupName();

  const load = useCallback(async () => {
    const result = await api.listNeeds(slug);
    if (result.ok) setNeeds(result.value);
  }, [api, slug]);

  useEffect(() => {
    // Loading the needs is what this component is for (as on the web).
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
    void api.getNeedLookups().then((result) => result.ok && setLookups(result.value));
  }, [api, load]);

  // Back from signing in: the sheet opens again on the need the donor left it for.
  if (pledgeTo && pledgeTo !== handled && needs.length > 0) {
    setHandled(pledgeTo);
    const need = needs.find((n) => n.publicId === pledgeTo);
    if (need && needLeft(need) > 0) setPledging(need);
  }

  if (needs.length === 0) return null;

  return (
    <View style={styles.section}>
      <SectionTitle>{t("Giving.board.onPage")}</SectionTitle>
      <Text variant="muted">{t("Giving.board.onPageIntro")}</Text>
      {thanks && (
        <View accessibilityLiveRegion="polite">
          <Text variant="label">{t("Giving.board.pledged")}</Text>
        </View>
      )}
      {needs.map((need) => (
        <NeedCard
          key={need.publicId}
          need={need}
          lookups={lookups}
          onPledge={() => {
            setThanks(false);
            setPledging(need);
          }}
        />
      ))}

      {pledging && (
        <PledgeSheet
          need={pledging}
          unit={lookupName(lookups.units, pledging.unit)}
          onClose={() => setPledging(null)}
          onSignIn={(screen) => {
            const need = pledging.publicId;
            setPledging(null);
            onSignIn(screen, need);
          }}
          onPledged={() => {
            setPledging(null);
            setThanks(true);
            void load();
          }}
        />
      )}
    </View>
  );
}

/** A code's name in the screen's language; the code itself until the lists arrive. */
export function useLookupName() {
  const { language } = useI18n();
  return (list: LookupItem[], code: string) => {
    const found = list.find((item) => item.code === code);
    return found ? localName(language, found) : code;
  };
}

/** One open need, with its figures and "Pledge". `showPlace` names the institution and its town, for the board. */
export function NeedCard({ need, lookups, onPledge, showPlace = false }: { need: PublicNeed; lookups: NeedLookups; onPledge: () => void; showPlace?: boolean }) {
  const { t, language } = useI18n();
  const dates = useDates();
  const palette = usePalette();
  const name = useLookupName();
  const left = needLeft(need);
  const unit = name(lookups.units, need.unit);

  return (
    <Card>
      <View style={styles.card} testID={`need-${need.publicId}`}>
        <View style={styles.titleRow}>
          <Text variant="heading" style={styles.grow}>
            {need.title}
          </Text>
          {need.priority === "Urgent" && (
            <View style={[styles.urgent, { borderColor: palette.danger, backgroundColor: palette.dangerSoft }]}>
              <Text variant="caption" style={{ color: palette.danger }}>
                {t("Giving.priority.Urgent")}
              </Text>
            </View>
          )}
        </View>
        {showPlace && (
          <Pressable accessibilityRole="link" onPress={() => router.push({ pathname: "/i/[slug]", params: { slug: need.institutionSlug } })}>
            <Text variant="label" style={{ color: palette.brand }}>
              {inLocale(language, need.institutionName, need.institutionNameSi, need.institutionNameTa)}
              <Text variant="muted">
                {" "}
                · {need.city}, {inLocale(language, need.district, need.districtSi, need.districtTa)}
              </Text>
            </Text>
          </Pressable>
        )}
        <Text variant="muted">
          {name(lookups.categories, need.category)}
          {need.deadline ? ` · ${t("Giving.board.deadline", { date: dates.full(need.deadline) })}` : ""}
        </Text>
        {need.description && <Text>{need.description}</Text>}
        <Progress need={need} unit={unit} />
        {left > 0 ? (
          <View style={styles.action}>
            <Button
              label={t("Giving.board.pledge")}
              icon="give"
              variant="secondary"
              onPress={onPledge}
            />
          </View>
        ) : (
          <Text variant="label">{t("Giving.board.allPledged")}</Text>
        )}
      </View>
    </Card>
  );
}

/** What arrived in full colour, what is promised lighter on top of it; the words carry the figures. */
function Progress({ need, unit }: { need: PublicNeed; unit: string }) {
  const { t } = useI18n();
  const palette = usePalette();
  const { received, promised } = needBar(need);

  return (
    <View style={styles.progress}>
      <View style={[styles.bar, { backgroundColor: palette.hairline }]} importantForAccessibility="no-hide-descendants">
        <View style={{ width: `${received}%`, backgroundColor: palette.primary }} />
        <View style={{ width: `${promised}%`, backgroundColor: palette.primary, opacity: 0.4 }} />
      </View>
      <Text variant="muted" testID="need-progress">
        {t("Giving.progress.figures", {
          received: formatQuantity(need.quantityReceived),
          pledged: formatQuantity(need.quantityPledged),
          needed: formatQuantity(need.quantityNeeded),
          unit,
        })}
      </Text>
    </View>
  );
}

export type PledgeSheetProps = {
  need: PublicNeed;
  unit: string;
  onClose: () => void;
  onSignIn: (screen: "/sign-in" | "/sign-up") => void;
  onPledged: () => void;
};

/**
 * Pledging part of a need (M13): how many. Asks for a sign-in only here. The server has the last
 * word on what is left: two donors can reach for the last units at once, and the one who loses is
 * told so here. The web's optional "when you expect to bring it" is left to the web (F78).
 */
export function PledgeSheet({ need, unit, onClose, onSignIn, onPledged }: PledgeSheetProps) {
  const { t } = useI18n();
  const palette = usePalette();
  const session = useSession();

  return (
    <Modal visible animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <SafeAreaView edges={["top", "bottom"]} style={[styles.fill, { backgroundColor: palette.canvas }]}>
        <View style={[styles.handle, { backgroundColor: palette.hairline }]} />
        <View style={styles.header}>
          <Text variant="title" accessibilityRole="header" style={styles.grow}>
            {t("Giving.pledge.title", { need: need.title })}
          </Text>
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
          <Text variant="muted">{t("Giving.pledge.left", { count: formatQuantity(needLeft(need)), unit })}</Text>
          {session.status === "loading" ? (
            <Loading />
          ) : session.status !== "authenticated" ? (
            <View style={styles.block}>
              <Text>{t("Giving.pledge.signInFirst")}</Text>
              <Button label={t("Discover.sheet.signIn")} onPress={() => onSignIn("/sign-in")} />
              <Button label={t("Discover.sheet.createAccount")} variant="secondary" onPress={() => onSignIn("/sign-up")} />
            </View>
          ) : session.activeInstitution ? (
            <Text>{t("Giving.pledge.institutionSession")}</Text>
          ) : (
            <PledgeForm need={need} unit={unit} onClose={onClose} onPledged={onPledged} />
          )}
        </ScrollView>
      </SafeAreaView>
    </Modal>
  );
}

function PledgeForm({ need, unit, onClose, onPledged }: Omit<PledgeSheetProps, "onSignIn">) {
  const { t } = useI18n();
  const api = useGivingApi();
  const [quantity, setQuantity] = useState("");
  const [invalid, setInvalid] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit() {
    setFailure(null);
    const value = parseQuantity(quantity);
    setInvalid(value === null);
    if (value === null) return;

    setBusy(true);
    const result = await api.pledge(need.publicId, value, null);
    setBusy(false);

    if (result.ok) return onPledged();
    if (result.failure.code === "invalid_details" && result.failure.fields.includes("quantity")) return setInvalid(true);
    setFailure(
      result.failure.status === 403 && result.failure.code === null ? t("Giving.pledge.notAllowed") : t(givingErrorKey(result.failure)),
    );
  }

  return (
    <View style={styles.block}>
      <TextField
        testID="pledge-quantity"
        label={t("Giving.pledge.quantity", { unit })}
        error={invalid ? t("Giving.pledge.quantityInvalid") : null}
        value={quantity}
        onChangeText={setQuantity}
        keyboardType="decimal-pad"
      />
      <FormError message={failure} />
      <Button label={t("Giving.pledge.save")} busy={busy} onPress={() => void submit()} />
      <Button label={t("Giving.pledge.cancel")} variant="secondary" onPress={onClose} />
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: spacing.sm },
  card: { gap: spacing.sm },
  titleRow: { flexDirection: "row", alignItems: "flex-start", gap: spacing.sm },
  grow: { flex: 1 },
  urgent: { borderWidth: 1, borderRadius: radius.pill, paddingHorizontal: spacing.sm + 2, paddingVertical: 2 },
  progress: { gap: 6 },
  bar: { flexDirection: "row", height: 10, borderRadius: 5, overflow: "hidden" },
  action: { alignSelf: "flex-start" },
  fill: { flex: 1 },
  handle: { alignSelf: "center", width: 40, height: 5, borderRadius: 3, marginTop: spacing.sm },
  header: { flexDirection: "row", alignItems: "flex-start", gap: spacing.sm, padding: spacing.md, paddingBottom: spacing.sm },
  close: { width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center" },
  content: { padding: spacing.md, paddingTop: 0, paddingBottom: spacing.xxl, gap: spacing.md, flexGrow: 1 },
  block: { gap: spacing.md },
});
