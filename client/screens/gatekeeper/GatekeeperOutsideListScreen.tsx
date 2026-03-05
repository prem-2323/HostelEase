import React, { useCallback, useMemo, useState } from "react";
import { useFocusEffect } from "@react-navigation/native";
import Animated, {
  FadeInDown,
  useSharedValue,
  withRepeat,
  withTiming,
  useAnimatedStyle,
  withSequence,
  interpolateColor
} from "react-native-reanimated";
import { Platform, StyleSheet, View, FlatList, Alert, Pressable } from "react-native";
import { useEffect } from "react";
import { ThemedView } from "@/components/ThemedView";
import { ThemedText } from "@/components/ThemedText";
import { Button } from "@/components/Button";
import { EmptyState } from "@/components/EmptyState";
import { ErrorState } from "@/components/ErrorState";
import { LoadingOverlay } from "@/components/LoadingOverlay";
import { gateApiRequest } from "@/lib/gate-api";
import { BorderRadius, Colors, Shadows, Spacing } from "@/constants/theme";
import { useAuth } from "@/contexts/AuthContext";
import { useTheme } from "@/hooks/useTheme";
import { FloatingBackground } from "@/components/FloatingBackground";
import { Feather } from "@expo/vector-icons";

type OutsideStudent = {
  userId: {
    _id: string;
    name: string;
    registerId: string;
    hostelBlock: string;
    roomNumber?: string;
  };
  currentState: string;
  lastExitTime?: string;
  updatedAt: string;
};

type ApprovedPass = {
  expectedReturnTime?: string;
  userId?: {
    _id?: string;
  };
};

const BlinkingGlow = ({ color, size = 12 }: { color: string; size?: number }) => {
  const opacity = useSharedValue(0.4);

  useEffect(() => {
    opacity.value = withRepeat(
      withSequence(
        withTiming(1, { duration: 1000 }),
        withTiming(0.4, { duration: 1000 })
      ),
      -1,
      true
    );
  }, []);

  const animatedStyle = useAnimatedStyle(() => ({
    opacity: opacity.value,
    transform: [{ scale: interpolateColor(opacity.value, [0.4, 1], [1, 1.2]) as any }],
  }));

  return (
    <View style={{ width: size, height: size, justifyContent: 'center', alignItems: 'center' }}>
      <Animated.View
        style={[
          {
            width: size,
            height: size,
            borderRadius: size / 2,
            backgroundColor: color,
            ...Platform.select({
              web: {
                boxShadow: `0 0 ${size / 2}px ${color}`,
              },
              default: {
                shadowColor: color,
                shadowOffset: { width: 0, height: 0 },
                shadowOpacity: 0.8,
                shadowRadius: 6,
                elevation: 4,
              },
            }),
          },
          animatedStyle,
        ]}
      />
    </View>
  );
};

export default function GatekeeperOutsideListScreen() {
  const { user } = useAuth();
  const { theme } = useTheme();
  const [items, setItems] = useState<OutsideStudent[]>([]);
  const [approvedPasses, setApprovedPasses] = useState<ApprovedPass[]>([]);
  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setErrorMessage(null);
    try {
      const results = await Promise.allSettled([
        gateApiRequest("GET", "/gate/outside").then(r => r.json()),
        gateApiRequest("GET", "/gate/passes/approved").then(r => r.json()),
      ]);

      const [outsideResult, approvedResult] = results;

      if (outsideResult.status === "fulfilled") {
        setItems(outsideResult.value.students || []);
      } else {
        throw new Error(outsideResult.reason?.message || "Failed to load outside list");
      }

      if (approvedResult.status === "fulfilled") {
        setApprovedPasses(approvedResult.value.passes || []);
      }
      // approved passes failing is non-critical, keep going
    } catch (error) {
      const message = error instanceof Error ? error.message : "Failed to load";
      setErrorMessage(message);
      Alert.alert("Error", message);
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load])
  );

  const [currentTime, setCurrentTime] = useState(new Date());

  useEffect(() => {
    const timer = setInterval(() => setCurrentTime(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);

  const expectedReturnLookup = useMemo(() => {
    const lookup = new Map<string, string>();
    for (const pass of approvedPasses) {
      const id = pass.userId?._id;
      if (id && pass.expectedReturnTime && !lookup.has(id)) {
        lookup.set(id, pass.expectedReturnTime);
      }
    }
    return lookup;
  }, [approvedPasses]);

  const outsideKeyExtractor = useCallback((item: OutsideStudent) => `outside-${item.userId?._id || item.updatedAt}`, []);

  const renderOutsideItem = useCallback(
    ({ item, index }: { item: OutsideStudent; index: number }) => {
      const expectedReturn = expectedReturnLookup.get(item.userId?._id) || "";
      const expectedDate = expectedReturn ? new Date(expectedReturn) : null;
      const isLate = expectedDate ? Date.now() > expectedDate.getTime() : false;
      const exitTime = item.lastExitTime
        ? new Date(item.lastExitTime).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
        : new Date(item.updatedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

      return (
        <Animated.View
          entering={FadeInDown.delay(index * 50)}
          style={[styles.card, { backgroundColor: theme.backgroundSecondary }]}
        >
          <View style={styles.cardHeader}>
            <View style={styles.userInfo}>
              <ThemedText type="h3" style={styles.name}>{item.userId?.name}</ThemedText>
              <ThemedText type="caption" secondary>{item.userId?.registerId} • {item.userId?.hostelBlock} {item.userId?.roomNumber ? `• Room ${item.userId.roomNumber}` : ''}</ThemedText>
            </View>
            <View style={styles.statusBadge}>
              <BlinkingGlow color={isLate ? Colors.status.error : Colors.status.success} size={10} />
              <ThemedText style={[styles.statusText, { color: isLate ? Colors.status.error : Colors.status.success }]}>
                {isLate ? "LATE" : "OUTSIDE"}
              </ThemedText>
            </View>
          </View>

          <View style={styles.cardDivider} />

          <View style={styles.metaGrid}>
            <View style={styles.metaItem}>
              <View style={styles.metaIconWrap}>
                <Feather name="log-out" size={12} color={theme.textSecondary} />
              </View>
              <View>
                <ThemedText type="caption" secondary>Exit</ThemedText>
                <ThemedText type="caption" style={{ fontWeight: '700' }}>{exitTime}</ThemedText>
              </View>
            </View>

            <View style={styles.metaItem}>
              <View style={styles.metaIconWrap}>
                <Feather name="clock" size={12} color={isLate ? Colors.status.error : theme.textSecondary} />
              </View>
              <View>
                <ThemedText type="caption" secondary>Deadline</ThemedText>
                <ThemedText type="caption" style={{ fontWeight: '700', color: isLate ? Colors.status.error : theme.text }}>
                  {expectedDate ? expectedDate.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : "N/A"}
                </ThemedText>
              </View>
            </View>

            <View style={styles.metaItem}>
              <View style={styles.metaIconWrap}>
                <Feather name="map-pin" size={12} color={theme.textSecondary} />
              </View>
              <View>
                <ThemedText type="caption" secondary>Gate</ThemedText>
                <ThemedText type="caption" style={{ fontWeight: '700' }}>#{user?.gateNumber || "Main"}</ThemedText>
              </View>
            </View>
          </View>
        </Animated.View>
      );
    },
    [expectedReturnLookup, user?.gateNumber, theme]
  );

  const emptyOutsideList = useMemo(
    () => <EmptyState title="No Students Outside" subtitle="All tracked students are currently inside campus/hostel." icon="check-circle" />,
    []
  );

  return (
    <ThemedView style={styles.container}>
      <FloatingBackground primaryColor={Colors.primary.main} secondaryColor={Colors.secondary.main} />

      {/* Unified Status Hub */}
      <Animated.View entering={FadeInDown.delay(50)} style={[styles.statusHub, { backgroundColor: theme.backgroundSecondary }]}>
        <View style={styles.hubLeft}>
          <View style={styles.hubDateWrap}>
            <ThemedText style={styles.hubTime}>{currentTime.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}</ThemedText>
            <ThemedText type="caption" secondary style={styles.hubDate}>{currentTime.toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' })}</ThemedText>
          </View>
        </View>
        <View style={styles.hubDivider} />
        <View style={styles.hubRight}>
          <View style={styles.hubStatusRow}>
            <BlinkingGlow color={items.some(i => {
              const expected = expectedReturnLookup.get(i.userId?._id);
              return expected && Date.now() > new Date(expected).getTime();
            }) ? Colors.status.error : Colors.status.success} size={10} />
            <ThemedText style={[styles.hubStatusText, {
              color: items.some(i => {
                const expected = expectedReturnLookup.get(i.userId?._id);
                return expected && Date.now() > new Date(expected).getTime();
              }) ? Colors.status.error : Colors.status.success
            }]}>
              {items.some(i => {
                const expected = expectedReturnLookup.get(i.userId?._id);
                return expected && Date.now() > new Date(expected).getTime();
              }) ? "ANOMALY DETECTED" : "REGION SECURE"}
            </ThemedText>
          </View>
          <ThemedText type="caption" secondary>Outside Surveillance Hub</ThemedText>
        </View>
      </Animated.View>

      <View style={styles.header}>
        <View>
          <ThemedText type="h1" style={styles.screenTitle}>Live Feed</ThemedText>
          <ThemedText type="body" secondary>Students currently tracked outside campus</ThemedText>
        </View>
        <Pressable onPress={load} style={[styles.refreshCircle, { backgroundColor: theme.backgroundSecondary }]}>
          <Feather name="refresh-ccw" size={18} color={theme.textSecondary} />
        </Pressable>
      </View>

      {errorMessage ? <ErrorState title="Sensor Link Failure" message={errorMessage} onRetry={() => void load()} /> : null}

      <FlatList
        data={items}
        contentContainerStyle={styles.listContainer}
        keyExtractor={outsideKeyExtractor}
        renderItem={renderOutsideItem}
        ListEmptyComponent={emptyOutsideList}
        showsVerticalScrollIndicator={false}
      />
      <LoadingOverlay visible={loading} message="Scanning perimeter..." icon="map-pin" />
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: Spacing.lg,
    marginBottom: Spacing.lg,
  },
  screenTitle: {
    fontWeight: "900",
    letterSpacing: -0.5,
  },
  refreshCircle: {
    width: 44,
    height: 44,
    borderRadius: 22,
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.05)',
    ...Shadows.sm
  },
  listContainer: {
    paddingHorizontal: Spacing.lg,
    paddingBottom: 40,
  },
  card: {
    borderRadius: BorderRadius.xl,
    padding: 16,
    marginBottom: Spacing.md,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.05)',
    ...Shadows.md,
  },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  userInfo: {
    flex: 1,
  },
  name: {
    fontWeight: "800",
    fontSize: 16,
    marginBottom: 2,
  },
  statusBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: 'rgba(255,255,255,0.03)',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.05)',
  },
  statusText: {
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 0.5,
  },
  cardDivider: {
    height: 1,
    backgroundColor: 'rgba(255,255,255,0.1)',
    marginBottom: 12,
  },
  metaGrid: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  metaItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  metaIconWrap: {
    width: 24,
    height: 24,
    borderRadius: 6,
    backgroundColor: 'rgba(0,0,0,0.05)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  // Status Hub Styles (Unified)
  statusHub: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 16,
    borderRadius: BorderRadius.xl,
    marginHorizontal: Spacing.lg,
    marginTop: Spacing.lg,
    marginBottom: Spacing.xl,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.05)',
    ...Shadows.card
  },
  hubLeft: { flex: 1.2 },
  hubRight: { flex: 1, alignItems: 'flex-end' },
  hubDivider: { width: 1, height: '100%', backgroundColor: 'rgba(255,255,255,0.1)', marginHorizontal: 16 },
  hubDateWrap: { gap: 2 },
  hubTime: { fontSize: 22, fontWeight: '800', fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace', letterSpacing: 1 },
  hubDate: { fontWeight: '600', textTransform: 'uppercase', fontSize: 10 },
  hubStatusRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 2 },
  hubStatusText: { fontSize: 11, fontWeight: '900', letterSpacing: 0.5 },
});
