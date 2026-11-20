import React, { useEffect, useState } from "react";
import { Alert, Platform, StyleSheet, TextInput, View } from "react-native";
import { Feather } from "@expo/vector-icons";
import * as Location from "expo-location";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/contexts/AuthContext";
import { useTheme } from "@/hooks/useTheme";
import { BorderRadius, Colors, Spacing } from "@/constants/theme";
import { ThemedText } from "@/components/ThemedText";
import { Button } from "@/components/Button";
import { apiRequest } from "@/lib/query-client";

export function InstitutionWorkspaceCard({
  showStaffInvite = false,
}: {
  showStaffInvite?: boolean;
}) {
  const { user } = useAuth();
  const { theme } = useTheme();
  const queryClient = useQueryClient();
  const [radiusMeters, setRadiusMeters] = useState("300");
  const [isSavingLocation, setIsSavingLocation] = useState(false);
  const { data: workspaceData } = useQuery({
    queryKey: ["institution/workspace", user?.institutionId],
    enabled: !!user?.institutionId,
    queryFn: async () => {
      const response = await apiRequest("GET", "/institutions/workspace");
      if (!response.ok) throw new Error("Institution details could not be loaded.");
      return response.json();
    },
  });
  const geofence = workspaceData?.institution?.geofence;

  useEffect(() => {
    if (geofence?.radiusMeters) setRadiusMeters(String(geofence.radiusMeters));
  }, [geofence?.radiusMeters]);

  const setCampusLocation = async () => {
    const radius = Number(radiusMeters);
    if (!Number.isFinite(radius) || radius < 25 || radius > 5000) {
      Alert.alert("Check the radius", "Enter a radius from 25 to 5,000 meters.");
      return;
    }

    setIsSavingLocation(true);
    try {
      let latitude: number;
      let longitude: number;
      if (Platform.OS === "web") {
        const position = await new Promise<GeolocationPosition>((resolve, reject) => {
          if (!navigator.geolocation) {
            reject(new Error("Location is not available in this browser."));
            return;
          }
          navigator.geolocation.getCurrentPosition(resolve, reject, {
            enableHighAccuracy: true,
            timeout: 15000,
          });
        });
        latitude = position.coords.latitude;
        longitude = position.coords.longitude;
      } else {
        const permission = await Location.requestForegroundPermissionsAsync();
        if (permission.status !== "granted") {
          throw new Error("Allow location access to set the campus boundary.");
        }
        const position = await Location.getCurrentPositionAsync({
          accuracy: Location.Accuracy.High,
        });
        latitude = position.coords.latitude;
        longitude = position.coords.longitude;
      }

      const response = await apiRequest("PUT", "/institutions/me/geofence", {
        latitude,
        longitude,
        radiusMeters: radius,
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Campus location could not be saved.");
      await queryClient.invalidateQueries({
        queryKey: ["institution/workspace", user?.institutionId],
      });
      Alert.alert("Location saved", "Attendance and gate checks now use this campus boundary.");
    } catch (error: any) {
      Alert.alert("Location not saved", error?.message || "Could not read your current location.");
    } finally {
      setIsSavingLocation(false);
    }
  };

  if (!user?.institutionName) return null;

  return (
    <View style={[styles.card, { backgroundColor: theme.backgroundSecondary }]}>
      <View style={styles.iconWrap}>
        <Feather name="layers" size={18} color={Colors.primary.main} />
      </View>
      <View style={styles.details}>
        <ThemedText type="caption" secondary style={styles.eyebrow}>
          YOUR INSTITUTION
        </ThemedText>
        <ThemedText type="body" style={styles.name}>
          {user.institutionName}
        </ThemedText>
        <ThemedText type="caption" secondary>
          {user.institutionType ? user.institutionType[0].toUpperCase() + user.institutionType.slice(1) : "Campus"} workspace
        </ThemedText>
      </View>
      <View style={[styles.codePill, { backgroundColor: theme.backgroundRoot }]}>
        <ThemedText type="caption" secondary>JOIN CODE</ThemedText>
        <ThemedText type="bodySmall" style={styles.code}>
          {user.institutionCode}
        </ThemedText>
      </View>
      {showStaffInvite && user.role === "admin" && user.gatekeeperInviteCode ? (
        <View style={[styles.inviteRow, { borderTopColor: theme.border }]}>
          <Feather name="key" size={15} color={Colors.secondary.main} />
          <ThemedText type="caption" secondary>Gate staff invite</ThemedText>
          <ThemedText type="bodySmall" style={styles.code}>
            {user.gatekeeperInviteCode}
          </ThemedText>
        </View>
      ) : null}
      {showStaffInvite && user.role === "admin" ? (
        <View style={[styles.locationSection, { borderTopColor: theme.border }]}>
          <View style={styles.locationHeading}>
            <Feather name="map-pin" size={15} color={Colors.primary.main} />
            <ThemedText type="bodySmall" style={styles.locationTitle}>Campus attendance boundary</ThemedText>
          </View>
          <ThemedText type="caption" secondary>
            {geofence
              ? `Location set · ${geofence.radiusMeters} m radius`
              : "Set this while at campus so GPS attendance and gate entry can be verified."}
          </ThemedText>
          <View style={styles.radiusRow}>
            <TextInput
              value={radiusMeters}
              onChangeText={setRadiusMeters}
              keyboardType="numeric"
              accessibilityLabel="Campus geofence radius in meters"
              style={[styles.radiusInput, { backgroundColor: theme.backgroundRoot, color: theme.text, borderColor: theme.border }]}
            />
            <ThemedText type="caption" secondary>meters</ThemedText>
            <Button onPress={setCampusLocation} loading={isSavingLocation}>
              {geofence ? "Update location" : "Set location"}
            </Button>
          </View>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: BorderRadius.lg,
    padding: Spacing.md,
    marginHorizontal: Spacing.lg,
    marginBottom: Spacing.md,
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    gap: Spacing.sm,
  },
  iconWrap: {
    width: 38,
    height: 38,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: Colors.primary.main + "16",
  },
  details: { flex: 1, minWidth: 120 },
  eyebrow: { fontWeight: "700", letterSpacing: 0.6 },
  name: { fontWeight: "700", marginVertical: 2 },
  codePill: {
    alignItems: "flex-end",
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 10,
  },
  code: { color: Colors.primary.main, fontWeight: "800", letterSpacing: 0.5 },
  inviteRow: {
    width: "100%",
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: Spacing.sm,
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.xs,
  },
  locationSection: {
    width: "100%",
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: Spacing.md,
    gap: Spacing.sm,
  },
  locationHeading: { flexDirection: "row", alignItems: "center", gap: Spacing.xs },
  locationTitle: { fontWeight: "700" },
  radiusRow: { flexDirection: "row", alignItems: "center", gap: Spacing.sm, flexWrap: "wrap" },
  radiusInput: {
    minWidth: 72,
    borderWidth: 1,
    borderRadius: BorderRadius.sm,
    paddingHorizontal: Spacing.sm,
    paddingVertical: Spacing.xs,
  },
});
