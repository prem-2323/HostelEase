import React, { useState } from "react";
import { Alert, StyleSheet, View } from "react-native";
import { Feather } from "@expo/vector-icons";
import { ThemedView } from "@/components/ThemedView";
import { ThemedText } from "@/components/ThemedText";
import { Button } from "@/components/Button";
import { LoadingOverlay } from "@/components/LoadingOverlay";
import { useAuth } from "@/contexts/AuthContext";
import { BorderRadius, Colors, Shadows, Spacing } from "@/constants/theme";
import { useTheme } from "@/hooks/useTheme";
import { FloatingBackground } from "@/components/FloatingBackground";
import Animated, { FadeInDown, useSharedValue, withRepeat, withTiming, withSequence, useAnimatedStyle, interpolateColor } from "react-native-reanimated";
import { useEffect } from "react";
import { Platform } from "react-native";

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

export default function GatekeeperProfileScreen() {
  const { user, logout } = useAuth();
  const { theme } = useTheme();
  const [loggingOut, setLoggingOut] = useState(false);
  const [currentTime, setCurrentTime] = useState(new Date());

  useEffect(() => {
    const timer = setInterval(() => setCurrentTime(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);

  const handleLogout = async () => {
    try {
      setLoggingOut(true);
      await logout();
    } catch (error) {
      Alert.alert("Logout Failed", error instanceof Error ? error.message : "Please try again.");
    } finally {
      setLoggingOut(false);
    }
  };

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
            <BlinkingGlow color={Colors.status.success} size={10} />
            <ThemedText style={[styles.hubStatusText, { color: Colors.status.success }]}>
              IDENTITY VERIFIED
            </ThemedText>
          </View>
          <ThemedText type="caption" secondary>Duty Personnel v2.4</ThemedText>
        </View>
      </Animated.View>

      <View style={styles.header}>
        <ThemedText type="h1" style={styles.screenTitle}>Personnel</ThemedText>
        <ThemedText type="body" secondary>Authenticated Gatekeeper Profile</ThemedText>
      </View>

      <Animated.View
        entering={FadeInDown.delay(100)}
        style={[styles.profileCard, { backgroundColor: theme.backgroundSecondary }]}
      >
        <View style={styles.avatarSection}>
          <View style={[styles.avatarCircle, { backgroundColor: theme.backgroundTertiary }]}>
            <Feather name="shield" size={40} color={Colors.primary.main} />
            <View style={styles.avatarGlow}>
              <BlinkingGlow color={Colors.primary.main} size={70} />
            </View>
          </View>
          <View style={styles.badgeWrap}>
            <ThemedText style={styles.roleBadge}>{user?.role?.toUpperCase() || "GATEKEEPER"}</ThemedText>
          </View>
        </View>

        <ThemedText type="h2" style={styles.userName}>{user?.name || "Officer Name"}</ThemedText>
        <ThemedText type="caption" secondary style={styles.userId}>{user?.registerId || "ID: - "}</ThemedText>

        <View style={styles.cardDivider} />

        <View style={styles.infoGrid}>
          <View style={styles.infoItem}>
            <View style={styles.infoIconWrap}>
              <Feather name="map-pin" size={14} color={Colors.secondary.main} />
            </View>
            <View>
              <ThemedText type="caption" secondary>Assigned Gate</ThemedText>
              <ThemedText type="body" style={{ fontWeight: '700' }}>#{user?.gateNumber || "Main"}</ThemedText>
            </View>
          </View>

          <View style={styles.infoItem}>
            <View style={styles.infoIconWrap}>
              <Feather name="navigation" size={14} color={Colors.primary.main} />
            </View>
            <View>
              <ThemedText type="caption" secondary>Deployment</ThemedText>
              <ThemedText type="body" style={{ fontWeight: '700' }}>Active Duty</ThemedText>
            </View>
          </View>
        </View>
      </Animated.View>

      <View style={{ flex: 1 }} />

      <Button
        onPress={handleLogout}
        fullWidth
        variant="outline"
        style={styles.logoutBtn}
        textStyle={{ color: Colors.status.error, fontWeight: '800' }}
        accessibilityRole="button"
        accessibilityLabel="Logout from terminal"
      >
        TERMINATE SESSION
      </Button>

      <LoadingOverlay visible={loggingOut} message="Wiping session..." icon="log-out" />
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  header: {
    paddingHorizontal: Spacing.lg,
    marginBottom: Spacing.xl,
  },
  screenTitle: {
    fontWeight: "900",
    letterSpacing: -0.5,
  },
  profileCard: {
    marginHorizontal: Spacing.lg,
    padding: Spacing.xl,
    borderRadius: 32,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.05)',
    ...Shadows.modal,
  },
  avatarSection: {
    marginBottom: Spacing.lg,
    alignItems: 'center',
    position: 'relative',
  },
  avatarCircle: {
    width: 100,
    height: 100,
    borderRadius: 50,
    justifyContent: 'center',
    alignItems: 'center',
    ...Shadows.md,
  },
  avatarGlow: {
    position: 'absolute',
    zIndex: -1,
  },
  badgeWrap: {
    position: 'absolute',
    bottom: -8,
    backgroundColor: Colors.primary.main,
    paddingHorizontal: 12,
    paddingVertical: 4,
    borderRadius: 12,
    ...Shadows.sm,
  },
  roleBadge: {
    color: '#fff',
    fontSize: 9,
    fontWeight: '900',
    letterSpacing: 1,
  },
  userName: {
    fontWeight: '800',
    marginBottom: 4,
  },
  userId: {
    fontWeight: '600',
    letterSpacing: 1,
    marginBottom: Spacing.lg,
  },
  cardDivider: {
    width: '100%',
    height: 1,
    backgroundColor: 'rgba(255,255,255,0.1)',
    marginBottom: Spacing.lg,
  },
  infoGrid: {
    width: '100%',
    flexDirection: 'row',
    justifyContent: 'space-around',
  },
  infoItem: {
    alignItems: 'center',
    gap: 8,
  },
  infoIconWrap: {
    width: 32,
    height: 32,
    borderRadius: 10,
    backgroundColor: 'rgba(0,0,0,0.05)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  logoutBtn: {
    marginHorizontal: Spacing.lg,
    marginBottom: Spacing.xl,
    height: 56,
    borderRadius: 20,
    borderColor: Colors.status.error + '40',
    borderWidth: 1,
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
