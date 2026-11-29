import { router } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { Pressable, ScrollView, StyleSheet, View } from "react-native";

import { localName } from "@/bookings/names";
import { EmptyState, Failed, Loading } from "@/components/bookings/states";
import { Button } from "@/components/button";
import { Icon } from "@/components/icon";
import { Card } from "@/components/screen";
import { Text } from "@/components/text";
import { useGivingApi } from "@/giving/api";
import { pledgeReturnPath } from "@/bookings/return-path";
import type { NeedLookups, PublicNeed } from "@/giving/types";
import { useI18n } from "@/i18n/i18n-provider";
import { radius, spacing } from "@/theme/colors";
import { usePalette } from "@/theme/use-theme";

import { NeedCard, PledgeSheet, useLookupName } from "./institution-needs";

/**
 * The needs board (plan 09, M12) on the phone: every institution's open needs, open to anyone,
 * narrowed by category. Each card names its place, and "Pledge" opens the same sheet as the
 * institution's page. Signing in from it comes back to that need on the institution's own page,
 * the only return path sign-in accepts (F81).
 */
export function NeedsBoard({ refreshKey = 0, onSettled }: { refreshKey?: number; onSettled?: () => void }) {
  const { t, language } = useI18n();
  const api = useGivingApi();
  const palette = usePalette();
  const lookupName = useLookupName();
  const [category, setCategory] = useState<string | null>(null);
  const [needs, setNeeds] = useState<PublicNeed[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [lookups, setLookups] = useState<NeedLookups>({ categories: [], units: [] });
  const [pledging, setPledging] = useState<PublicNeed | null>(null);
  const [thanks, setThanks] = useState(false);

  const load = useCallback(async () => {
    setFailed(false);
    const result = await api.listBoard(category);
    if (result.ok) setNeeds(result.value);
    else setFailed(true);
    onSettled?.();
    // A new onSettled callback on its own must not fetch again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [api, category]);

  useEffect(() => {
    // Loading the board is what this component is for; refreshKey asks again.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load, refreshKey]);

  useEffect(() => {
    void api.getNeedLookups().then((result) => result.ok && setLookups(result.value));
  }, [api]);

  const chips = [{ code: null, label: t("Giving.board.all") }, ...lookups.categories.map((c) => ({ code: c.code, label: localName(language, c) }))];

  return (
    <View style={styles.board}>
      {lookups.categories.length > 0 && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips} accessibilityLabel={t("Giving.board.category")}>
          {chips.map((chip) => {
            const chosen = chip.code === category;
            return (
              <Pressable
                key={chip.code ?? "all"}
                accessibilityRole="button"
                accessibilityState={{ selected: chosen }}
                onPress={() => setCategory(chip.code)}
                style={[styles.chip, { borderColor: chosen ? palette.primary : palette.hairline, backgroundColor: chosen ? palette.primary : palette.surface }]}
              >
                <Text variant="label" style={{ color: chosen ? palette.onPrimary : palette.fg }}>
                  {chip.label}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>
      )}

      {thanks && (
        <View style={[styles.notice, { backgroundColor: palette.successSoft, borderLeftColor: palette.success }]}>
          <Icon name="check" size={18} color={palette.success} />
          <Text accessibilityLiveRegion="polite" variant="label" style={styles.grow}>
            {t("Giving.board.pledged")}
          </Text>
        </View>
      )}

      {failed ? (
        <Failed message={t("Discover.loadFailed")} onRetry={() => void load()} />
      ) : needs === null ? (
        <Loading />
      ) : needs.length === 0 ? (
        <EmptyState message={category ? t("Giving.board.noMatch") : t("Giving.board.none")} />
      ) : (
        needs.map((need) => (
          <NeedCard
            key={need.publicId}
            need={need}
            lookups={lookups}
            showPlace
            onPledge={() => {
              setThanks(false);
              setPledging(need);
            }}
          />
        ))
      )}

      {pledging && (
        <PledgeSheet
          need={pledging}
          unit={lookupName(lookups.units, pledging.unit)}
          onClose={() => setPledging(null)}
          onSignIn={(screen) => {
            const need = pledging;
            setPledging(null);
            router.push({ pathname: screen, params: { next: pledgeReturnPath(need.institutionSlug, need.publicId) } });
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

/** The way into the board from Explore: what it is, and one button. */
export function NeedsBoardCard() {
  const { t } = useI18n();
  const palette = usePalette();
  return (
    <Card>
      <View style={styles.card}>
        <View style={styles.title}>
          <Icon name="give" size={20} color={palette.primary} />
          <Text variant="heading" style={styles.grow}>
            {t("Giving.board.title")}
          </Text>
        </View>
        <Text variant="muted">{t("Giving.board.intro")}</Text>
        <View style={styles.action}>
          <Button label={t("Giving.board.title")} variant="secondary" icon="forward" onPress={() => router.push("/needs")} />
        </View>
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  board: { gap: spacing.md },
  chips: { gap: spacing.xs + 2, paddingVertical: 2 },
  chip: { borderWidth: 1, borderRadius: radius.pill, paddingHorizontal: spacing.md, minHeight: 40, justifyContent: "center" },
  notice: { flexDirection: "row", alignItems: "center", gap: spacing.sm, borderLeftWidth: 4, borderRadius: radius.md, padding: spacing.sm + 4 },
  grow: { flex: 1 },
  card: { gap: spacing.sm },
  title: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  action: { alignSelf: "flex-start" },
});
